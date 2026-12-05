const $ = (id) => document.getElementById(id);
function render(job) {
  const active = Boolean(job && (job.state === "running" || job.state === "paused"));
  const running = Boolean(job && job.state === "running");
  const paused = Boolean(job && job.state === "paused");
  $("loadCourses").disabled = active;
  $("course").disabled = active;
  $("quality").disabled = active;
  $("start").style.display = active ? "none" : "block";
  $("pause").style.display = running ? "block" : "none";
  $("resume").style.display = paused ? "block" : "none";
  $("cancel").style.display = active ? "block" : "none";
  if (!job) { $("status").textContent = "Belum ada job."; return; }
  $("status").textContent = `Status: ${job.state}\nProgress: ${job.completed}/${job.total ?? "?"}${job.activeFilename ? `\nAktif: ${job.activeFilename}` : ""}\n\n${(job.logs || []).join("\n")}`;
}
async function refresh() { const response = await chrome.runtime.sendMessage({ type: "status" }); render(response?.job); }
async function command(message) { const response = await chrome.runtime.sendMessage(message); if (!response?.ok) $("status").textContent = `Error: ${response?.error || "gagal"}`; await refresh(); }
$("loadCourses").addEventListener("click", async () => { $("loadCourses").disabled = true; try { const response = await chrome.runtime.sendMessage({ type: "courses" }); if (!response.ok) throw new Error(response.error); const select = $("course"); select.innerHTML = ""; for (const course of response.courses) { const option = document.createElement("option"); option.value = course.id; option.textContent = `${course.title} (${course.id})`; select.append(option); } $("status").textContent = `${response.courses.length} course ditemukan.`; } catch (error) { $("status").textContent = `Error: ${error.message}`; } finally { $("loadCourses").disabled = false; } });
$("start").addEventListener("click", () => { const courseId = $("course").value; if (!courseId) { $("status").textContent = "Muat dan pilih course terlebih dahulu."; return; } command({ type: "start", courseId, qualityIndex: Number($("quality").value) }); });
$("pause").addEventListener("click", () => command({ type: "pause" })); $("resume").addEventListener("click", () => command({ type: "resume" })); $("cancel").addEventListener("click", () => command({ type: "cancel" })); setInterval(refresh, 1000); refresh();
