/**
 * TempSaaS Dashboard Management Script
 * Integrated with Supabase Bearer Auth & Backend API Routes
 */

(function () {
    // --- Auth Check ---
    const token = localStorage.getItem('supabase_token');

    // If no local token exists, redirect unless handled via cookies
    if (!token) {
        window.location.href = '/';
        return;
    }

    // Common API headers helper
    function getAuthHeaders(extraHeaders = {}) {
        const headers = { ...extraHeaders };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }
        return headers;
    }

    // --- Core Operations ---
    function loadDomains() {
        const tbody = document.getElementById('domains-list');

        fetch('/api/domains', {
            headers: getAuthHeaders()
        })
        .then(res => {
            if (res.status === 401) {
                localStorage.removeItem('supabase_token');
                window.location.href = '/';
                return null;
            }
            return res.json();
        })
        .then(data => {
            if (!data) return;
            
            // Normalize payload array vs wrapped object { domains: [] }
            const domains = Array.isArray(data) ? data : (data.domains || []);

            if (!tbody) return;

            if (domains.length === 0) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="5" class="px-6 py-12 text-center text-slate-400 dark:text-slate-500 font-medium">
                            <div class="flex flex-col items-center justify-center gap-2">
                                <span class="material-symbols-outlined text-3xl opacity-60">dns</span>
                                <p>No domains integrated yet. Click "Add Domain" to get started.</p>
                            </div>
                        </td>
                    </tr>
                `;
                return;
            }

            let html = '';
            domains.forEach(d => {
                const date = d.created_at 
                    ? new Date(d.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
                    : 'N/A';

                const badge = d.is_public 
                    ? `<span class="bg-emerald-100 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-2.5 py-1 rounded-md text-[10px] font-extrabold uppercase tracking-wider border border-emerald-200 dark:border-emerald-500/20">Public</span>` 
                    : `<span class="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2.5 py-1 rounded-md text-[10px] font-extrabold uppercase tracking-wider border border-slate-200 dark:border-slate-700">Private</span>`;
                
                const safeDomain = escapeHtml(d.domain);
                const imapInfo = escapeHtml(d.imap_email || `catchall@${d.domain}`);

                html += `
                <tr class="hover:bg-slate-50/50 dark:hover:bg-white/[0.02] transition-colors border-b border-slate-100 dark:border-white/5 last:border-0">
                    <td class="px-6 py-4">
                        <div class="font-bold text-slate-800 dark:text-slate-200 text-[15px] flex items-center gap-2">
                            <span class="material-symbols-outlined text-slate-400 text-sm">language</span>
                            ${safeDomain}
                        </div>
                    </td>
                    <td class="px-6 py-4">
                        <div class="text-xs text-slate-500 dark:text-slate-400 font-mono">${imapInfo}</div>
                    </td>
                    <td class="px-6 py-4">${badge}</td>
                    <td class="px-6 py-4 text-right text-slate-400 dark:text-slate-500 text-xs font-medium">${date}</td>
                    <td class="px-6 py-4 text-center">
                        <div class="flex items-center justify-center gap-2">
                            <button onclick="toggleVisibility('${d.id}', ${!d.is_public})" title="${d.is_public ? 'Make Private' : 'Make Public'}" class="text-slate-400 hover:text-primary transition-colors p-1 flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-white/5">
                                <span class="material-symbols-outlined text-lg">${d.is_public ? 'visibility_off' : 'visibility'}</span>
                            </button>
                            <button onclick="deleteDomain('${d.id}')" title="Delete Domain" class="text-slate-400 hover:text-red-500 transition-colors p-1 flex items-center justify-center rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10">
                                <span class="material-symbols-outlined text-lg">delete</span>
                            </button>
                        </div>
                    </td>
                </tr>`;
            });

            tbody.innerHTML = html;
        })
        .catch(err => {
            console.error('[Dashboard Load Error]:', err);
            if (tbody) {
                tbody.innerHTML = '<tr><td colspan="5" class="px-6 py-8 text-center text-red-500">Failed to load domains. Please refresh.</td></tr>';
            }
        });
    }

    // --- Action Handlers ---
    window.deleteDomain = function(id) {
        if (!confirm("Are you sure you want to delete this domain setup? Visitors will no longer be able to use it.")) return;
        
        fetch(`/api/domains/${id}`, {
            method: 'DELETE',
            headers: getAuthHeaders()
        })
        .then(res => res.json())
        .then(data => {
            if (data.error || data.message && !data.success) {
                alert(data.error || data.message);
            } else {
                loadDomains();
            }
        })
        .catch(err => console.error('[Delete Error]:', err));
    };

    window.toggleVisibility = function(id, makePublic) {
        const act = makePublic ? "publicly expose" : "privatize";
        if (!confirm(`Are you sure you want to ${act} this domain?`)) return;

        fetch(`/api/domains/${id}/toggle_visibility`, {
            method: 'PUT',
            headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ is_public: makePublic })
        })
        .then(res => res.json())
        .then(data => {
            if (data.error) {
                alert(data.error);
            } else {
                loadDomains();
            }
        })
        .catch(err => console.error('[Toggle Error]:', err));
    };

    // --- DOM Event Listeners ---
    document.addEventListener('DOMContentLoaded', () => {
        const saveBtn = document.getElementById('save-domain-btn');
        const logoutBtn = document.getElementById('logout-btn');
        const domainInput = document.getElementById('domain-input');

        if (saveBtn) {
            saveBtn.addEventListener('click', () => {
                const domain = domainInput ? domainInput.value.trim().toLowerCase() : '';
                const is_public = document.getElementById('public-toggle')?.checked || false;
                const errObj = document.getElementById('modal-error');

                if (!domain) {
                    if (errObj) {
                        errObj.textContent = "Error: Domain name is required.";
                        errObj.classList.remove('hidden');
                    }
                    return;
                }

                saveBtn.innerHTML = `<span class="material-symbols-outlined text-sm animate-spin">sync</span> Provisioning Node...`;
                saveBtn.disabled = true;

                fetch('/api/domains/add', {
                    method: 'POST',
                    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
                    body: JSON.stringify({ domain, is_public })
                })
                .then(res => res.json())
                .then(data => {
                    if (data.error) {
                        if (errObj) {
                            errObj.textContent = data.error;
                            errObj.classList.remove('hidden');
                        }
                    } else {
                        const modal = document.getElementById('add-modal');
                        if (modal) modal.classList.add('hidden');
                        if (domainInput) domainInput.value = '';
                        if (errObj) errObj.classList.add('hidden');
                        loadDomains();
                    }
                })
                .catch(() => {
                    if (errObj) {
                        errObj.textContent = "Network synchronization failure.";
                        errObj.classList.remove('hidden');
                    }
                })
                .finally(() => {
                    saveBtn.innerHTML = `<span class="material-symbols-outlined text-sm">cloud_upload</span> Integrate Gateway`;
                    saveBtn.disabled = false;
                });
            });
        }

        if (logoutBtn) {
            logoutBtn.addEventListener('click', () => {
                localStorage.removeItem('supabase_token');
                fetch('/api/logout', { method: 'POST' }).finally(() => {
                    window.location.href = '/';
                });
            });
        }

        // Initial Load
        loadDomains();
    });

    // Helper: Escapes unsafe strings to prevent HTML Injection/XSS
    function escapeHtml(str) {
        return String(str || '').replace(/[&<>"']/g, match => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[match]));
    }
})();
