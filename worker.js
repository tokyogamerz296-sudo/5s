import PostalMime from "postal-mime";

// Helper for consistent JSON responses
function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

function notFound() {
  return jsonResponse({ error: "Not found" }, 404);
}

function randomAddress(domain) {
  const id = crypto.randomUUID().split("-")[0];
  return `${id}@${domain}`;
}

// ---------- Incoming Email Handler ----------

export async function email(message, env, ctx) {
  const ttl = parseInt(env.MESSAGE_TTL_SECONDS || "86400", 10);
  
  // Parse raw email stream using postal-mime
  const rawEmail = await new Response(message.raw).arrayBuffer();
  const parsed = await PostalMime.parse(rawEmail);

  const emailData = {
    id: crypto.randomUUID(),
    from: message.from,
    to: message.to,
    subject: parsed.subject || "(no subject)",
    date: parsed.date || new Date().toISOString(),
    html: parsed.html || null,
    text: parsed.text || null,
    receivedAt: Date.now(),
    hasAttachments: parsed.attachments && parsed.attachments.length > 0,
  };

  const recipient = message.to.toLowerCase();

  // 1. Save the parsed email object
  await env.MAILBOX.put(`msg:${emailData.id}`, JSON.stringify(emailData), {
    expirationTtl: ttl,
  });

  // 2. Append ID to the address inbox index
  const inboxKey = `inbox:${recipient}`;
  const existing = await env.MAILBOX.get(inboxKey);
  const ids = existing ? JSON.parse(existing) : [];
  ids.unshift(emailData.id);

  await env.MAILBOX.put(inboxKey, JSON.stringify(ids), {
    expirationTtl: ttl,
  });
}

// ---------- HTTP API & Dashboard Handler ----------

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;
    const domain = env.DOMAIN || "yourdomain.com";
    const ttl = parseInt(env.MESSAGE_TTL_SECONDS || "86400", 10);

    // Handle CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
      });
    }

    // Serve Frontend Dashboard on Root /
    if (pathname === "/" && request.method === "GET") {
      return new Response(getDashboardHTML(domain), {
        headers: { "Content-Type": "text/html;charset=UTF-8" },
      });
    }

    // API: GET /api/new
    if (pathname === "/api/new" && request.method === "GET") {
      const address = randomAddress(domain);
      await env.MAILBOX.put(`inbox:${address}`, JSON.stringify([]), {
        expirationTtl: ttl,
      });
      return jsonResponse({ address });
    }

    // API: GET /api/inbox/:address
    if (pathname.startsWith("/api/inbox/") && request.method === "GET") {
      const address = decodeURIComponent(pathname.replace("/api/inbox/", "")).toLowerCase();
      const inboxRaw = await env.MAILBOX.get(`inbox:${address}`);
      
      if (!inboxRaw) return jsonResponse({ address, messages: [] });

      const ids = JSON.parse(inboxRaw);
      const messages = [];

      for (const id of ids) {
        const raw = await env.MAILBOX.get(`msg:${id}`);
        if (raw) {
          const m = JSON.parse(raw);
          messages.push({
            id: m.id,
            from: m.from,
            subject: m.subject,
            date: m.date,
            receivedAt: m.receivedAt,
            hasAttachments: m.hasAttachments,
          });
        }
      }
      return jsonResponse({ address, messages });
    }

    // API: GET /api/message/:id
    if (pathname.startsWith("/api/message/") && request.method === "GET") {
      const id = pathname.replace("/api/message/", "");
      const raw = await env.MAILBOX.get(`msg:${id}`);
      if (!raw) return notFound();
      return jsonResponse(JSON.parse(raw));
    }

    // API: DELETE /api/message/:id
    if (pathname.startsWith("/api/message/") && request.method === "DELETE") {
      const id = pathname.replace("/api/message/", "");
      await env.MAILBOX.delete(`msg:${id}`);
      return jsonResponse({ deleted: id });
    }

    return notFound();
  },
};

// ---------- Embedded Frontend Interface ----------

function getDashboardHTML(domain) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>TempMail Dashboard</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <script src="https://unpkg.com/lucide@latest"></script>
</head>
<body class="bg-slate-900 text-slate-100 min-h-screen flex flex-col font-sans">
  
  <header class="border-b border-slate-800 bg-slate-950/50 backdrop-blur px-6 py-4 flex items-center justify-between">
    <div class="flex items-center space-x-2">
      <i data-lucide="mail" class="text-indigo-400 w-6 h-6"></i>
      <span class="font-bold text-lg tracking-wide">TempMail</span>
    </div>
    <span class="text-xs bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 px-2.5 py-1 rounded-full">
      Domain: @${domain}
    </span>
  </header>

  <main class="flex-1 max-w-6xl w-full mx-auto p-4 md:p-6 grid grid-cols-1 md:grid-cols-12 gap-6">
    
    <!-- Top Bar / Address Box -->
    <div class="md:col-span-12 bg-slate-800/50 border border-slate-700/50 p-4 rounded-xl flex flex-col sm:flex-row items-center justify-between gap-4">
      <div class="flex items-center space-x-3 w-full sm:w-auto">
        <div class="bg-indigo-600/20 p-2.5 rounded-lg text-indigo-400">
          <i data-lucide="at-sign" class="w-5 h-5"></i>
        </div>
        <div class="overflow-hidden">
          <p class="text-xs text-slate-400 font-medium">Your Temporary Email</p>
          <p id="address" class="text-lg font-mono font-bold text-slate-100 truncate">Generating...</p>
        </div>
      </div>
      
      <div class="flex items-center space-x-2 w-full sm:w-auto justify-end">
        <button onclick="copyAddress()" class="flex-1 sm:flex-none flex items-center justify-center space-x-1.5 bg-slate-700 hover:bg-slate-600 px-4 py-2 rounded-lg text-sm transition">
          <i data-lucide="copy" class="w-4 h-4"></i>
          <span>Copy</span>
        </button>
        <button onclick="createNewAddress()" class="flex-1 sm:flex-none flex items-center justify-center space-x-1.5 bg-indigo-600 hover:bg-indigo-500 px-4 py-2 rounded-lg text-sm font-medium transition">
          <i data-lucide="refresh-cw" class="w-4 h-4"></i>
          <span>New Address</span>
        </button>
      </div>
    </div>

    <!-- Inbox List Column -->
    <div class="md:col-span-5 bg-slate-800/30 border border-slate-800 rounded-xl flex flex-col overflow-hidden h-[600px]">
      <div class="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-800/20">
        <h2 class="font-semibold text-slate-300 text-sm flex items-center space-x-2">
          <span>Inbox</span>
          <span id="msg-count" class="bg-slate-700 text-slate-300 text-xs px-2 py-0.5 rounded-full">0</span>
        </h2>
        <span class="text-xs text-slate-500 flex items-center gap-1">
          <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span> Auto-sync
        </span>
      </div>
      <div id="inbox-list" class="flex-1 overflow-y-auto divide-y divide-slate-800/50">
        <div class="p-8 text-center text-slate-500 text-sm">Waiting for incoming emails...</div>
      </div>
    </div>

    <!-- Message Content View -->
    <div id="message-view" class="md:col-span-7 bg-slate-800/30 border border-slate-800 rounded-xl flex flex-col overflow-hidden h-[600px]">
      <div class="p-8 text-center text-slate-500 my-auto">
        <i data-lucide="inbox" class="w-12 h-12 mx-auto mb-3 opacity-30"></i>
        Select an email to read its contents
      </div>
    </div>

  </main>

  <script>
    let currentAddress = "";
    let selectedMsgId = null;
    let pollInterval = null;

    async function createNewAddress() {
      const res = await fetch('/api/new');
      const data = await res.json();
      currentAddress = data.address;
      document.getElementById('address').innerText = currentAddress;
      document.getElementById('message-view').innerHTML = \`
        <div class="p-8 text-center text-slate-500 my-auto">
          <i data-lucide="inbox" class="w-12 h-12 mx-auto mb-3 opacity-30"></i>
          Select an email to read its contents
        </div>\`;
      lucide.createIcons();
      fetchInbox();
    }

    async function fetchInbox() {
      if (!currentAddress) return;
      try {
        const res = await fetch('/api/inbox/' + encodeURIComponent(currentAddress));
        const data = await res.json();
        renderInbox(data.messages || []);
      } catch (err) {
        console.error("Failed to fetch inbox", err);
      }
    }

    function renderInbox(messages) {
      document.getElementById('msg-count').innerText = messages.length;
      const listEl = document.getElementById('inbox-list');
      
      if (messages.length === 0) {
        listEl.innerHTML = '<div class="p-8 text-center text-slate-500 text-sm">Waiting for incoming emails...</div>';
        return;
      }

      listEl.innerHTML = messages.map(m => \`
        <div onclick="loadMessage('\${m.id}')" class="p-4 cursor-pointer hover:bg-slate-800/60 transition \${selectedMsgId === m.id ? 'bg-slate-800/80 border-l-2 border-indigo-500' : ''}">
          <div class="flex justify-between items-start mb-1">
            <span class="font-medium text-sm text-slate-200 truncate w-2/3">\${escapeHtml(m.from)}</span>
            <span class="text-[10px] text-slate-500">\${new Date(m.receivedAt).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
          </div>
          <p class="text-xs text-slate-400 font-semibold truncate mb-1">\${escapeHtml(m.subject)}</p>
        </div>
      \`).join('');
    }

    async function loadMessage(id) {
      selectedMsgId = id;
      fetchInbox(); // Highlight selected item
      const view = document.getElementById('message-view');
      view.innerHTML = '<div class="p-8 text-center text-slate-500 my-auto">Loading message...</div>';

      const res = await fetch('/api/message/' + id);
      const msg = await res.json();

      const bodyContent = msg.html 
        ? \`<iframe srcdoc="\${escapeAttr(msg.html)}" class="w-full h-full bg-white rounded-lg border-0"></iframe>\`
        : \`<pre class="whitespace-pre-wrap font-sans text-sm text-slate-300 p-4">\${escapeHtml(msg.text || '')}</pre>\`;

      view.innerHTML = \`
        <div class="p-4 border-b border-slate-800 bg-slate-800/20 flex justify-between items-start">
          <div>
            <h3 class="font-bold text-slate-100 text-base mb-1">\${escapeHtml(msg.subject)}</h3>
            <p class="text-xs text-slate-400">From: <span class="text-slate-200">\${escapeHtml(msg.from)}</span></p>
          </div>
          <button onclick="deleteMessage('\${msg.id}')" class="text-red-400 hover:text-red-300 p-1.5 rounded-lg hover:bg-red-500/10 transition">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        </div>
        <div class="flex-1 p-4 overflow-hidden">
          \${bodyContent}
        </div>
      \`;
      lucide.createIcons();
    }

    async function deleteMessage(id) {
      await fetch('/api/message/' + id, { method: 'DELETE' });
      selectedMsgId = null;
      document.getElementById('message-view').innerHTML = \`
        <div class="p-8 text-center text-slate-500 my-auto">
          <i data-lucide="inbox" class="w-12 h-12 mx-auto mb-3 opacity-30"></i>
          Select an email to read its contents
        </div>\`;
      lucide.createIcons();
      fetchInbox();
    }

    function copyAddress() {
      navigator.clipboard.writeText(currentAddress);
      alert('Address copied to clipboard!');
    }

    function escapeHtml(str) {
      return (str || '').replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    function escapeAttr(str) {
      return (str || '').replace(/"/g, '&quot;');
    }

    // Init
    createNewAddress();
    setInterval(fetchInbox, 3000); // Poll every 3 seconds
  </script>
</body>
</html>`;
}
