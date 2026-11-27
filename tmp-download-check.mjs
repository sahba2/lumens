// Temporary QA helper: verifies that object download buttons use the real
// model downloadUrl and that models without an archive are disabled.
const port = process.env.CDP_PORT ?? "9223";
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const target = targets.find((item) => item.type === "page");
if (!target) throw new Error("No Chrome page target found");

const socket = new WebSocket(target.webSocketDebuggerUrl);
let nextId = 0;
const pending = new Map();

socket.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (!message.id || !pending.has(message.id)) return;
  const { resolve, reject } = pending.get(message.id);
  pending.delete(message.id);
  message.error ? reject(new Error(message.error.message)) : resolve(message.result);
};

const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });

await new Promise((resolve, reject) => {
  socket.onopen = resolve;
  socket.onerror = reject;
});

await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", {
  width: 1440,
  height: 1100,
  deviceScaleFactor: 1,
  mobile: false,
});
await send("Page.navigate", { url: "http://127.0.0.1:3212/" });
await new Promise((resolve) => setTimeout(resolve, 10000));

const rows = await send("Runtime.evaluate", {
  expression: `(() => {
    const articles = [...document.querySelectorAll("#objects article")];
    return JSON.stringify(articles.map((article) => {
      const title = article.querySelector("h3")?.textContent?.trim();
      const button = [...article.querySelectorAll("button")].find((node) => node.textContent.includes("دانلود"));
      return button ? { title, disabled: button.disabled, hint: button.title } : { title, disabled: null };
    }));
  })()`,
  returnByValue: true,
});
console.log("cards:", rows.result.value);

const clicked = await send("Runtime.evaluate", {
  expression: `(() => {
    window.__modelDownloadHrefs = [];
    HTMLAnchorElement.prototype.click = function () {
      window.__modelDownloadHrefs.push(this.href);
    };
    const button = [...document.querySelectorAll("#objects article button")].find(
      (node) => node.textContent.includes("دانلود") && !node.disabled,
    );
    button?.click();
    return JSON.stringify({ label: button?.textContent?.trim(), hrefs: window.__modelDownloadHrefs });
  })()`,
  returnByValue: true,
});
console.log("click:", clicked.result.value);

socket.close();
