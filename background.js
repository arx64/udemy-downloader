const API = "https://www.udemy.com/api-2.0";
const DETAIL_FIELDS = "?fields[lecture]=asset,description,download_url,is_free,last_watched_second&fields[asset]=asset_type,length,media_license_token,course_is_drmed,media_sources,captions,thumbnail_sprite,slides,slide_urls,download_urls,external_url&q=0.22342364271298698";
const KEY = "job";
const ENROLLMENTS_QUERY = `query enrolledCourses($page: Int!, $pageSize: MaxResultsPerPage!) { me { enrollments { courseEnrollments(page: $page, pageSize: $pageSize) { course { id title } } } } }`;
let running = false;

const getJob = async () => (await chrome.storage.local.get(KEY))[KEY] || null;
const setJob = (job) => chrome.storage.local.set({ [KEY]: job });
const now = () => {
  const parts = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).reduce((result, part) => ({ ...result, [part.type]: part.value }), {});
  return `[${parts.day}-${parts.month}-${parts.year} ${parts.hour}:${parts.minute}:${parts.second}]`;
};
function safeName(value) { return value.replace(/[\\/:*?"<>|]/g, "_").replace(/\s+/g, " ").trim() || "lecture"; }
function addLog(job, message) { job.logs = [...(job.logs || []).slice(-99), `${now()} ${message}`]; }
async function apiFetch(url) { const response = await fetch(url, { credentials: "include", headers: { Accept: "application/json" } }); if (!response.ok) throw new Error(`${response.status} ${response.statusText}`); return response.json(); }

async function listCourses() {
  const response = await fetch("https://www.udemy.com/api/2024-01/graphql/", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query: ENROLLMENTS_QUERY, variables: { page: 0, pageSize: 100 } }) });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  const rows = (await response.json())?.data?.me?.enrollments?.courseEnrollments;
  if (!Array.isArray(rows)) throw new Error("Daftar course tidak ditemukan.");
  return rows.map((row) => row.course).filter((course) => course?.id && course?.title);
}

function filenameParts(filename) {
  const normalized = filename.replaceAll("\\", "/");
  return { full: normalized, base: normalized.split("/").pop() };
}

async function isAlreadyComplete(filename) {
  const expected = filenameParts(filename);
  // query mencari basename/full path; endsWith dipakai karena Chrome dapat mengembalikan absolute path.
  const history = await chrome.downloads.search({ query: [expected.base], orderBy: ["-startTime"] });
  return history.some((item) => {
    if (item.state !== "complete" || !item.filename) return false;
    const actual = filenameParts(item.filename);
    return actual.base === expected.base || actual.full.endsWith(`/${expected.full}`);
  });
}

async function startJob({ courseId, qualityIndex }) {
  const current = await getJob();
  if (current?.state === "running" || current?.state === "paused") throw new Error("Download sedang berjalan.");
  if (current && String(current.courseId) === String(courseId) && current.qualityIndex === qualityIndex && ["cancelled", "error"].includes(current.state)) {
    current.state = "running";
    current.activeDownloadId = null;
    addLog(current, "Melanjutkan dari posisi tersimpan dan riwayat download Chrome.");
    await setJob(current);
    processQueue();
    return;
  }
  const course = await apiFetch(`${API}/courses/${courseId}/`);
  if (!course.title) throw new Error("object.title tidak ditemukan.");
  const job = { state: "running", courseId: String(courseId), qualityIndex, title: course.title, folder: safeName(course.title), nextUrl: `${API}/users/me/subscribed-courses/${courseId}/lectures/`, pageResults: [], pageIndex: 0, lectureNumber: 0, total: null, completed: 0, activeDownloadId: null, logs: [] };
  addLog(job, `Course: ${job.title}`);
  addLog(job, "Memeriksa riwayat download Chrome sebelum setiap lecture.");
  await setJob(job);
  processQueue();
}

async function processQueue() {
  if (running) return;
  running = true;
  try {
    while (true) {
      const job = await getJob();
      if (!job || job.state !== "running" || job.activeDownloadId !== null) return;
      if (job.pageIndex >= job.pageResults.length) {
        if (!job.nextUrl) { job.state = "done"; addLog(job, "Selesai."); await setJob(job); return; }
        const page = await apiFetch(job.nextUrl);
        job.pageResults = Array.isArray(page.results) ? page.results : [];
        job.pageIndex = 0;
        job.nextUrl = page.next || null;
        if (job.total === null && page.count != null) job.total = page.count;
        await setJob(job);
      }
      const result = job.pageResults[job.pageIndex++];
      if (!result?.id) { await setJob(job); continue; }
      job.lectureNumber++;
      const lectureId = result.id;
      const detail = await apiFetch(`${API}/users/me/subscribed-courses/${job.courseId}/lectures/${lectureId}/${DETAIL_FIELDS}`);
      const file = detail?.asset?.download_urls?.Video?.[job.qualityIndex]?.file;
      if (!file) { addLog(job, `#${job.lectureNumber} (${lectureId}): kualitas tidak tersedia, dilewati.`); await setJob(job); continue; }
      const ext = file.split("?")[0].match(/\.([a-z0-9]{2,5})$/i)?.[1] || "mp4";
      const filename = `${job.folder}/lecture-${String(job.lectureNumber).padStart(3, "0")}-${lectureId}.${ext}`;
      if (await isAlreadyComplete(filename)) {
        job.completed++;
        addLog(job, `#${job.lectureNumber} (${lectureId}): ditemukan di history Chrome, dilewati.`);
        await setJob(job);
        continue;
      }
      const downloadId = await chrome.downloads.download({ url: file, filename, saveAs: false, conflictAction: "overwrite" });
      job.activeDownloadId = downloadId;
      job.activeFilename = filename;
      addLog(job, `#${job.lectureNumber} (${lectureId}): download dimulai.`);
      await setJob(job);
      return;
    }
  } catch (error) {
    const job = await getJob();
    if (job) { job.state = "error"; addLog(job, `Error: ${error.message}`); await setJob(job); }
  } finally { running = false; }
}

chrome.downloads.onChanged.addListener(async (delta) => {
  const job = await getJob();
  if (!job || job.activeDownloadId !== delta.id) return;
  if (delta.state?.current === "complete") {
    job.completed++;
    job.activeDownloadId = null;
    addLog(job, `Selesai: ${job.activeFilename}`);
    delete job.activeFilename;
    await setJob(job);
    processQueue();
  } else if (delta.state?.current === "interrupted" && job.state !== "cancelled") {
    job.state = "error";
    job.activeDownloadId = null;
    addLog(job, `Download gagal: ${job.activeFilename}`);
    await setJob(job);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    if (message.type === "status") return sendResponse({ ok: true, job: await getJob() });
    if (message.type === "courses") return sendResponse({ ok: true, courses: await listCourses() });
    if (message.type === "start") await startJob(message);
    if (message.type === "pause") { const job = await getJob(); if (job?.activeDownloadId !== null) await chrome.downloads.pause(job.activeDownloadId); if (job) { job.state = "paused"; await setJob(job); } }
    if (message.type === "resume") { const job = await getJob(); if (job) { job.state = "running"; if (job.activeDownloadId !== null) await chrome.downloads.resume(job.activeDownloadId); await setJob(job); processQueue(); } }
    if (message.type === "cancel") { const job = await getJob(); if (job) { const downloadId = job.activeDownloadId; job.activeDownloadId = null; job.state = "cancelled"; addLog(job, "Job dibatalkan; posisi tersimpan untuk dilanjutkan."); await setJob(job); if (downloadId !== null) await chrome.downloads.cancel(downloadId); } }
    sendResponse({ ok: true });
  })().catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});
chrome.runtime.onStartup.addListener(processQueue);
