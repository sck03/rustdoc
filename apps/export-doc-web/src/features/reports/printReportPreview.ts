import { buildPrintSourceHtml } from "./printReportPreviewDocument.ts";

export function printReportPreviewHtml(html: string, title: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    if (!html.trim()) {
      reject(new Error("当前没有可打印的预览内容。"));
      return;
    }

    const frame = document.createElement("iframe");
    let settled = false;
    let printStarted = false;
    let printDispatched = false;
    const readiness = new AbortController();
    let cleanupTimer = 0;
    let timeoutTimer = 0;
    let fallbackLoadTimer = 0;
    let printCompletionTimer = 0;
    let focusCompletionTimer = 0;
    let previewWindow: Window | null = null;

    const finishAfterPrint = () => settle();
    const abort = () => settle(signal.reason);
    const finishAfterFocus = () => {
      window.clearTimeout(focusCompletionTimer);
      focusCompletionTimer = window.setTimeout(() => settle(), 150);
    };

    function cleanup() {
      readiness.abort();
      signal.removeEventListener("abort", abort);
      frame.removeEventListener("load", printLoadedFrame);
      window.clearTimeout(cleanupTimer);
      window.clearTimeout(timeoutTimer);
      window.clearTimeout(fallbackLoadTimer);
      window.clearTimeout(printCompletionTimer);
      window.clearTimeout(focusCompletionTimer);
      window.removeEventListener("focus", finishAfterFocus);
      previewWindow?.removeEventListener("afterprint", finishAfterPrint);
      frame.remove();
    }

    function settle(error?: unknown) {
      if (settled) {
        return;
      }

      settled = true;
      readiness.abort();
      signal.removeEventListener("abort", abort);
      if (printDispatched) cleanupTimer = window.setTimeout(cleanup, 1000);
      else cleanup();
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    }

    frame.title = title;
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("sandbox", "allow-same-origin allow-modals");
    frame.style.position = "fixed";
    frame.style.right = "0";
    frame.style.bottom = "0";
    frame.style.width = "1px";
    frame.style.height = "1px";
    frame.style.border = "0";
    frame.style.opacity = "0";
    frame.style.pointerEvents = "none";

    const printLoadedFrame = () => {
      if (settled || printStarted) {
        return;
      }

      printStarted = true;
      window.clearTimeout(timeoutTimer);
      window.clearTimeout(fallbackLoadTimer);
      void withTimeout(waitForPrintReady(frame, readiness.signal), 5000, signal)
        .finally(() => readiness.abort())
        .then(() => {
          try {
            signal.throwIfAborted();
            if (settled) return;
            previewWindow = frame.contentWindow;
            if (!previewWindow) {
              throw new Error("无法打开打印窗口。");
            }

            previewWindow.focus();
            previewWindow.addEventListener("afterprint", finishAfterPrint, { once: true });
            window.addEventListener("focus", finishAfterFocus, { once: true });
            printDispatched = true;
            previewWindow.print();
            if (!settled) {
              printCompletionTimer = window.setTimeout(() => settle(), 120000);
            }
          } catch (error) {
            settle(error);
          }
        }).catch(settle);
    };

    frame.addEventListener("load", printLoadedFrame, { once: true });
    signal.addEventListener("abort", abort, { once: true });

    timeoutTimer = window.setTimeout(() => {
      settle(new Error("打印预览载入超时。"));
    }, 10000);

    frame.srcdoc = buildPrintSourceHtml(html);
    document.body.appendChild(frame);
    fallbackLoadTimer = window.setTimeout(printLoadedFrame, 800);
  });
}

async function waitForPrintReady(frame: HTMLIFrameElement, signal: AbortSignal) {
  signal.throwIfAborted();
  const previewWindow = frame.contentWindow;
  const previewDocument = frame.contentDocument;
  if (!previewWindow || !previewDocument) {
    throw new Error("无法读取打印预览，请重新生成预览后重试。");
  }

  previewDocument.title = "";

  if (previewDocument.readyState !== "complete") {
    await new Promise<void>((resolve, reject) => {
      const loaded = () => { signal.removeEventListener("abort", aborted); resolve(); };
      const aborted = () => reject(signal.reason);
      previewWindow.addEventListener("load", loaded, { once: true, signal });
      signal.addEventListener("abort", aborted, { once: true });
    });
  }

  if (previewDocument.fonts) await withTimeout(previewDocument.fonts.ready, 5000, signal);
  signal.throwIfAborted();

  const imageTasks = Array.from(previewDocument.images || []).map((image) => waitForImageReady(image, signal));
  await Promise.all(imageTasks);
  signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    let handle = previewWindow.requestAnimationFrame(() => {
      handle = previewWindow.requestAnimationFrame(() => { signal.removeEventListener("abort", aborted); resolve(); });
    });
    const aborted = () => { previewWindow.cancelAnimationFrame(handle); reject(signal.reason); };
    signal.addEventListener("abort", aborted, { once: true });
  });
}

function waitForImageReady(image: HTMLImageElement, signal: AbortSignal) {
  signal.throwIfAborted();
  const failure = () => new Error("打印图片未能完整载入，请重新生成预览后重试。");
  if (image.complete) {
    if (!image.naturalWidth) return Promise.reject(failure());
    return typeof image.decode === "function" ? image.decode().catch(() => { throw failure(); }) : Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    let settled = false;
    let timer = 0;

    function finish(error?: unknown) {
      if (settled) {
        return;
      }

      settled = true;
      window.clearTimeout(timer);
      image.removeEventListener("load", loaded);
      image.removeEventListener("error", failed);
      signal.removeEventListener("abort", aborted);
      if (error) reject(error); else resolve();
    }

    const loaded = () => finish(image.naturalWidth ? undefined : failure());
    const failed = () => finish(failure());
    const aborted = () => finish(signal.reason);
    image.addEventListener("load", loaded, { once: true });
    image.addEventListener("error", failed, { once: true });
    signal.addEventListener("abort", aborted, { once: true });
    timer = window.setTimeout(failed, 4000);
  });
}

function withTimeout<T>(task: Promise<T>, ms: number, signal: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    const finish = (error?: unknown) => {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", aborted);
      if (error) reject(error);
    };
    const aborted = () => finish(signal.reason);
    const timer = window.setTimeout(() => finish(new Error("等待打印预览资源超时。")), ms);
    signal.addEventListener("abort", aborted, { once: true });
    task.then(
      (value) => {
        finish();
        resolve(value);
      },
      (error) => {
        finish(error);
      },
    );
  });
}
