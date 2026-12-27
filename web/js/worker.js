// Keep the runtime in this worker for subsequent simulation requests.
const runtimeURL = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";
let runtime;

self.onmessage = async ({ data }) => {
  if (data.type !== "init" || runtime) return;
  self.postMessage({ type: "connected" });
  try {
    const { loadPyodide } = await import(runtimeURL + "pyodide.mjs");
    runtime = await loadPyodide({ indexURL: runtimeURL });
    const pythonVersion = runtime.runPython("import sys\nsys.version.split()[0]");
    self.postMessage({ type: "ready", pythonVersion });
  } catch (error) {
    console.error("Python startup failed", error);
    self.postMessage({ type: "error" });
  }
};
