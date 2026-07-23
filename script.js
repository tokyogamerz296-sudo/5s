/**
 * No Mail - Main Temporary Mail & UI Interaction Handler
 * Provides automatic inbox updates, PostalMime parsing, attachment decoding,
 * custom domain/alias modal management, vault history, and mobile touch support.
 */

document.addEventListener('DOMContentLoaded', () => {
    // --- DOM Elements ---
    const emailInputText = document.getElementById('email-address-text');
    const copyBtn = document.getElementById('copy-btn');
    const generateBtn = document.getElementById('generate-btn');
    const mobileRefreshBtn = document.getElementById('mobile-refresh-btn');
    const mobileGenerateBtn = document.getElementById('mobile-generate-btn');
    const manualRefreshBtn = document.getElementById('manual-refresh-btn');
    const toast = document.getElementById('toast');
    const customBtn = document.getElementById('custom-btn');
    const privacyNotice = document.getElementById('privacy-notice');
    const closePrivacyBtn = document.getElementById('close-privacy-btn');
    const inboxContainer = document.getElementById('inbox-container');
    const unreadCount = document.getElementById('unread-count');

    // Email Modal
    const emailModal = document.getElementById('email-modal');
    const closeEmailModalBtn = document.getElementById('close-email-modal');
    const modalIframe = document.getElementById('modal-iframe');
    const downloadEmlBtn = document.getElementById('download-eml-btn');

    // Input Modal (Custom / Domain / Recovery)
    const inputModal = document.getElementById('input-modal');
    const closeInputModal = document.getElementById('close-input-modal');
    const inputModalTitle = document.getElementById('input-modal-title');
    const inputModalDesc = document.getElementById('input-modal-desc');
    const inputModalIcon = document.getElementById('input-modal-icon');
    const inputModalField = document.getElementById('input-modal-field');
    const inputModalError = document.getElementById('input-modal-error');
    const inputModalSubmit = document.getElementById('input-modal-submit');
    const inputModalBtnText = document.getElementById('input-modal-btn-text');
    const domainSelect = document.getElementById('domain-select');
    const domainGenerateBtn = document.getElementById('domain-generate-btn');
    const inputModalAt = document.getElementById('input-modal-at');

    // Authentication & Navigation Modals
    const profileNavBtn = document.getElementById('profile-nav-btn');
    const loginModal = document.getElementById('login-modal');
    const authEmail = document.getElementById('auth-email');
    const authPass = document.getElementById('auth-pass');
    const authLoginBtn = document.getElementById('auth-login-btn');
    const authSignupBtn = document.getElementById('auth-signup-btn');
    const authError = document.getElementById('auth-error');
    const authSuccess = document.getElementById('auth-success');

    // Custom Domain Forwarding Modal
    const customDomainBtn = document.getElementById('custom-domain-btn');
    const customDomainModal = document.getElementById('custom-domain-modal');
    const closeCustomDomainModal = document.getElementById('close-custom-domain-modal');
    const forwardingAddressCode = document.getElementById('forwarding-address');
    const copyForwardBtn = document.getElementById('copy-forward-btn');
    const startTrackingBtn = document.getElementById('start-tracking-btn');

    // --- Application State ---
    let currentEmailsData = {};
    let knownEmailIds = new Set();
    let currentViewingEmailId = null;
    let fetchTimer = null;

    // --- Helper Functions ---
    function generateRandomString(length) {
        const characters = 'abcdefghijklmnopqrstuvwxyz0123456789';
        let result = '';
        for (let i = 0; i < length; i++) {
            result += characters.charAt(Math.floor(Math.random() * characters.length));
        }
        return result;
    }

    function getSavedEmail() {
        const saved = localStorage.getItem('temp_mail_address');
        if (saved && saved.includes('@')) {
            return saved;
        }
        const hash = window.location.hash.substring(1);
        if (hash && hash.includes('@')) {
            return hash;
        }
        return null;
    }

    function saveEmail(emailAddress) {
        localStorage.setItem('temp_mail_address', emailAddress);
        window.location.hash = emailAddress;
        addToHistory(emailAddress);
    }

    function addToHistory(email) {
        let history = JSON.parse(localStorage.getItem('temp_mail_history') || '[]');
        history = history.filter(e => e !== email);
        history.unshift(email);
        if (history.length > 15) history.pop();
        localStorage.setItem('temp_mail_history', JSON.stringify(history));
    }

    function generateNewEmail() {
        const randomName = generateRandomString(8);
        let domain = 'bbinl.site';
        if (domainSelect && domainSelect.options && domainSelect.options.length > 0) {
            const randomIndex = Math.floor(Math.random() * domainSelect.options.length);
            domain = domainSelect.options[randomIndex].value;
        }
        const newEmail = `${randomName}@${domain}`;
        if (emailInputText) emailInputText.textContent = newEmail;
        saveEmail(newEmail);
        knownEmailIds.clear();
        renderEmails([]);
        fetchEmails();
    }

    function initializeEmail() {
        const savedEmail = getSavedEmail();
        if (savedEmail && emailInputText) {
            emailInputText.textContent = savedEmail;
            window.history.replaceState(null, null, `#${savedEmail}`);
            fetchEmails();
        } else {
            generateNewEmail();
        }
    }

    window.addEventListener('hashchange', () => {
        const savedEmail = getSavedEmail();
        if (savedEmail && emailInputText && savedEmail !== emailInputText.textContent) {
            emailInputText.textContent = savedEmail;
            localStorage.setItem('temp_mail_address', savedEmail);
            knownEmailIds.clear();
            fetchEmails();
        }
    });

    // --- Audio Notification ---
    function playNotificationSound() {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const audioCtx = new AudioCtx();
            const oscillator = audioCtx.createOscillator();
            const gainNode = audioCtx.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(audioCtx.destination);
            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(880, audioCtx.currentTime); // A5
            oscillator.frequency.exponentialRampToValueAtTime(1760, audioCtx.currentTime + 0.1); // A6
            gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
            gainNode.gain.linearRampToValueAtTime(0.5, audioCtx.currentTime + 0.05);
            gainNode.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.2);

            oscillator.start(audioCtx.currentTime);
            oscillator.stop(audioCtx.currentTime + 0.2);
        } catch (e) {
            console.error("Audio Notification Blocked:", e);
        }
    }

    // --- Welcome Email Generator ---
    function getWelcomeEmail(emailAddress) {
        return {
            id: 'welcome-' + emailAddress,
            from: '"No Mail Security" <hello@nomail.com>',
            subject: 'Welcome to your Secure Inbox! 🚀',
            date: new Date().toUTCString(),
            snippet: 'Your temporary workspace is active. Guard your main inbox against spam...',
            html: `
                <div style="font-family: 'Inter', sans-serif; color: #334155; max-width: 580px; margin: 0 auto; padding: 20px; border-radius: 12px; background: #ffffff; border: 1px solid #e2e8f0; line-height: 1.5;">
                    <h1 style="color: #2563eb; margin: 0 0 15px 0; font-size: 22px;">Welcome to No Mail</h1>
                    <p style="font-size: 14px; margin: 0 0 20px 0;">Your address <strong>${emailAddress}</strong> is active and waiting for packets.</p>
                    <div style="background: #f8fafc; padding: 15px; border-radius: 8px; margin: 20px 0; border: 1px solid #e2e8f0;">
                        <h3 style="margin: 0 0 10px 0; color: #0f172a; font-size: 15px;">Fast Facts</h3>
                        <ul style="margin: 0; padding-left: 20px; color: #475569; font-size: 13px;">
                            <li style="margin-bottom: 6px;">Zero logs or identity tracking.</li>
                            <li style="margin-bottom: 6px;">Live automatic syncing every few seconds.</li>
                            <li style="margin-bottom: 0;">Inbound attachments and rich HTML rendering supported.</li>
                        </ul>
                    </div>
                </div>
            `,
            attachments: [],
            isWelcome: true
        };
    }

    // --- Fetching & Ingestion ---
    function fetchEmails() {
        if (fetchTimer) clearTimeout(fetchTimer);

        const currentEmail = emailInputText ? emailInputText.textContent : '';
        if (!currentEmail || currentEmail === "Loading...") {
            fetchTimer = setTimeout(fetchEmails, 1000);
            return;
        }

        fetch(`/api/get_emails?email=${encodeURIComponent(currentEmail)}`)
            .then(res => res.json())
            .then(async data => {
                if (data.error && data.error !== 'No email provided') {
                    console.error("API Error:", data.error);
                    return;
                }
                let emailsList = data.emails || [];

                for (let email of emailsList) {
                    const messy = email.snippet && (
                        email.snippet.includes('--') ||
                        email.snippet.toLowerCase().includes('content-type:') ||
                        email.snippet.toLowerCase().includes('received:') ||
                        email.snippet.toLowerCase().includes('mime-version:') ||
                        email.snippet.includes('=20') ||
                        email.snippet.trim() === ""
                    );

                    if (messy && email.html) {
                        try {
                            let parser;
                            if (typeof PostalMime === 'function') {
                                parser = new PostalMime();
                            } else if (window.postalMime && typeof window.postalMime.parse === 'function') {
                                parser = window.postalMime;
                            } else if (window.postalMime && window.postalMime.default && typeof window.postalMime.default === 'function') {
                                parser = new window.postalMime.default();
                            }

                            if (parser) {
                                const parsed = await parser.parse(email.html);
                                let cleanText = parsed.text || "";
                                if (!cleanText && parsed.html) {
                                    cleanText = parsed.html.replace(/<[^>]*>?/gm, '');
                                }
                                email.snippet = cleanText.substring(0, 150).replace(/\s+/g, " ").trim();
                            }
                        } catch (e) {
                            console.warn("PostalMime snippet extraction issue:", e);
                        }
                    }

                    if (email.snippet) {
                        email.snippet = email.snippet
                            .replace(/=([0-9A-F]{2})/gi, (match, p1) => {
                                try { return String.fromCharCode(parseInt(p1, 16)); } catch (e) { return match; }
                            })
                            .replace(/=\r?\n/g, '')
                            .replace(/\s+/g, ' ')
                            .trim();
                    }
                }

                emailsList.push(getWelcomeEmail(currentEmail));
                renderEmails(emailsList);
            })
            .catch(err => console.error("Network Fetch Error:", err))
            .finally(() => {
                if (fetchTimer) clearTimeout(fetchTimer);
                fetchTimer = setTimeout(fetchEmails, 5000);
            });
    }

    function renderEmails(emails) {
        if (!inboxContainer) return;
        currentEmailsData = {};

        if (emails.length === 0) {
            inboxContainer.innerHTML = `
                <div class="glass-box p-8 rounded-xl flex flex-col items-center justify-center text-center transition-all border border-dashed border-slate-300 dark:border-slate-600/50">
                    <div class="w-16 h-16 rounded-full bg-slate-100 dark:bg-slate-800/50 flex items-center justify-center mb-3">
                        <span class="material-symbols-outlined text-4xl text-slate-400 dark:text-slate-500">hourglass_empty</span>
                    </div>
                    <h3 class="text-base font-bold text-slate-800 dark:text-white">Awaiting Incoming Packets</h3>
                    <p class="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mx-auto">Emails sent to your temporary address will automatically appear here within seconds.</p>
                </div>
            `;
            if (unreadCount) unreadCount.textContent = "0 Messages";
            return;
        }

        if (unreadCount) unreadCount.textContent = `${emails.length} Messages`;

        let html = '';
        let isFirstLoad = knownEmailIds.size === 0;
        let newArrived = false;

        emails.forEach((email) => {
            if (!knownEmailIds.has(email.id)) {
                knownEmailIds.add(email.id);
                if (!isFirstLoad && !email.isWelcome) {
                    newArrived = true;
                }
            }
            currentEmailsData[email.id] = email;
            const rawFrom = email.from || "Unknown";
            const fromName = rawFrom.split('<')[0].replace(/"/g, '').trim() || "Unknown";
            const initial = fromName.charAt(0).toUpperCase();

            let displayDate = email.date;
            try {
                const d = new Date(email.date);
                if (!isNaN(d.getTime())) {
                    const now = new Date();
                    if (d.toDateString() === now.toDateString()) {
                        displayDate = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                    } else {
                        displayDate = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
                    }
                }
            } catch (e) { }

            html += `
            <div onclick="openEmailModal('${email.id}')" class="glass-box p-4 rounded-xl flex gap-4 transition-all hover:border-blue-500/30 cursor-pointer active:scale-[0.99] mb-2">
                <div class="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-sm shrink-0">
                    ${initial}
                </div>
                <div class="overflow-hidden w-full">
                    <div class="flex justify-between items-start mb-1">
                        <span class="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold truncate pr-2">${fromName}</span>
                        <div class="flex items-center gap-1 shrink-0">
                            ${email.attachments && email.attachments.length > 0 ? `<span class="material-symbols-outlined text-xs text-slate-400">attach_file</span>` : ''}
                            <span class="text-[10px] text-slate-400 font-medium">${displayDate}</span>
                        </div>
                    </div>
                    <h4 class="font-bold text-slate-900 dark:text-white text-sm mb-0.5 truncate">${email.subject || '(No Subject)'}</h4>
                    <p class="text-xs text-slate-500 dark:text-slate-400 truncate">${email.snippet || ''}</p>
                </div>
            </div>
            `;
        });

        inboxContainer.innerHTML = html;

        if (newArrived) {
            playNotificationSound();
        }
    }

    // --- Modal Handler ---
    window.openEmailModal = async function (id) {
        const email = currentEmailsData[id];
        if (!email) return;

        currentViewingEmailId = id;

        const subjectEl = document.getElementById('modal-subject');
        const fromEl = document.getElementById('modal-from');
        const dateEl = document.getElementById('modal-date');
        const attContainer = document.getElementById('modal-attachments');

        if (subjectEl) subjectEl.textContent = email.subject || "No Subject";
        if (fromEl) fromEl.textContent = email.from;
        if (dateEl) dateEl.textContent = email.date;

        if (email.isWelcome) {
            if (modalIframe) {
                modalIframe.srcdoc = `<html><head><base target="_blank"><style>body{margin:0;font-family:sans-serif;}</style></head><body>${email.html}</body></html>`;
            }
            if (attContainer) attContainer.classList.add('hidden');
            if (emailModal) {
                emailModal.classList.remove('hidden');
                setTimeout(() => {
                    emailModal.classList.remove('opacity-0');
                    if (emailModal.firstElementChild) emailModal.firstElementChild.classList.remove('scale-95');
                }, 10);
            }
            return;
        }

        if (modalIframe) {
            modalIframe.srcdoc = `<div style="display:flex;justify-content:center;align-items:center;height:100vh;font-family:sans-serif;color:#666;background-color:#fff;">
                <div style="text-align:center;">
                    <div style="border:3px solid #f3f3f3;border-top:3px solid #3b82f6;border-radius:50%;width:24px;height:24px;animation:spin 1s linear infinite;margin:0 auto 10px;"></div>
                    Parsing email content...
                </div>
                <style>@keyframes spin {0%{transform:rotate(0deg);}100%{transform:rotate(360deg);}}</style>
            </div>`;
        }

        try {
            let parser;
            if (typeof PostalMime === 'function') {
                parser = new PostalMime();
            } else if (window.postalMime && typeof window.postalMime.parse === 'function') {
                parser = window.postalMime;
            } else if (window.postalMime && window.postalMime.default && typeof window.postalMime.default === 'function') {
                parser = new window.postalMime.default();
            } else {
                throw new Error("PostalMime library unavailable");
            }

            const parsedEmail = await parser.parse(email.html);

            if (subjectEl) subjectEl.textContent = parsedEmail.subject || "(No Subject)";
            if (fromEl && parsedEmail.from) {
                fromEl.textContent = parsedEmail.from.address ? `${parsedEmail.from.name || ''} <${parsedEmail.from.address}>` : email.from;
            }

            let finalHtml = parsedEmail.html || `<pre style="font-family: sans-serif; white-space: pre-wrap; padding: 1.5rem; margin: 0; font-size: 14px; color: #333; background: #fff;">${parsedEmail.text || ''}</pre>`;

            // CID inline image parsing
            if (parsedEmail.attachments && parsedEmail.attachments.length > 0) {
                parsedEmail.attachments.forEach(att => {
                    if (att.contentId) {
                        const contentType = att.contentType || att.mimeType || 'application/octet-stream';
                        const cid = att.contentId.replace(/[<>]/g, '');
                        let base64Data = "";
                        if (att.content instanceof Uint8Array || att.content instanceof ArrayBuffer) {
                            const bytes = new Uint8Array(att.content);
                            let binary = '';
                            for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
                            base64Data = `data:${contentType};base64,${btoa(binary)}`;
                        } else if (typeof att.content === 'string') {
                            base64Data = `data:${contentType};base64,${att.content}`;
                        }

                        if (base64Data) {
                            finalHtml = finalHtml.split(`cid:${cid}`).join(base64Data);
                        }
                    }
                });
            }

            if (finalHtml.includes('<head>')) {
                finalHtml = finalHtml.replace('<head>', '<head><base target="_blank">');
            } else if (finalHtml.includes('<html>')) {
                finalHtml = finalHtml.replace('<html>', '<html><head><base target="_blank"></head>');
            } else {
                finalHtml = `<html><head><base target="_blank"><style>body{margin:0;font-family:sans-serif;}</style></head><body>${finalHtml}</body></html>`;
            }

            if (modalIframe) modalIframe.srcdoc = finalHtml;
            email.attachments = parsedEmail.attachments || [];
        } catch (e) {
            console.error("Mime Parsing Error:", e);
            if (subjectEl) subjectEl.textContent = email.subject || "No Subject";

            let cleanText = email.html || '';
            const bodyStart = cleanText.search(/\r?\n\r?\n/);
            if (bodyStart !== -1) {
                cleanText = cleanText.substring(bodyStart).trim();
            }

            if (modalIframe) {
                modalIframe.srcdoc = `<html><head><style>body{margin:0;font-family:sans-serif;}</style></head><body><pre style="white-space: pre-wrap; padding: 1.5rem; margin: 0; font-size: 14px; color: #333;">${cleanText}</pre></body></html>`;
            }
        }

        // Render attachments
        if (attContainer) {
            if (email.attachments && email.attachments.length > 0) {
                attContainer.classList.remove('hidden');
                let attHtml = '';
                email.attachments.forEach(att => {
                    let sizeKb = Math.round((att.size || 0) / 1024);
                    let base64 = "";
                    if (att.content instanceof Uint8Array || att.content instanceof ArrayBuffer) {
                        const bytes = new Uint8Array(att.content);
                        let binary = '';
                        for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
                        base64 = btoa(binary);
                    } else if (typeof att.content === 'string') {
                        base64 = att.content;
                    }

                    const contentType = att.contentType || att.mimeType || 'application/octet-stream';
                    if (base64) {
                        attHtml += `<a href="data:${contentType};base64,${base64}" download="${att.filename || 'attachment'}" class="inline-flex items-center gap-2 bg-slate-100 dark:bg-white/10 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer transition-all shrink-0"><span class="material-symbols-outlined text-sm">attach_file</span> <span class="truncate max-w-[150px]">${att.filename || 'file'}</span> <span class="text-[10px] opacity-60">(${sizeKb}KB)</span></a>`;
                    }
                });
                attContainer.innerHTML = attHtml;
            } else {
                attContainer.classList.add('hidden');
                attContainer.innerHTML = '';
            }
        }

        if (emailModal) {
            emailModal.classList.remove('hidden');
            setTimeout(() => {
                emailModal.classList.remove('opacity-0');
                if (emailModal.firstElementChild) emailModal.firstElementChild.classList.remove('scale-95');
            }, 10);
        }
    };

    if (closeEmailModalBtn) {
        closeEmailModalBtn.addEventListener('click', () => {
            if (!emailModal) return;
            emailModal.classList.add('opacity-0');
            if (emailModal.firstElementChild) emailModal.firstElementChild.classList.add('scale-95');
            setTimeout(() => emailModal.classList.add('hidden'), 300);
        });
    }

    // --- Input / Vault Modal Logic ---
    function openInputModal(type) {
        if (!inputModal) return;
        if (inputModalField) inputModalField.value = '';
        if (inputModalError) inputModalError.classList.add('hidden');

        const historySection = document.getElementById('modal-history-section');
        const historyList = document.getElementById('modal-history-list');

        if (type === 'custom') {
            if (inputModalTitle) inputModalTitle.textContent = 'Custom Mailbox';
            if (inputModalDesc) inputModalDesc.textContent = 'Create a custom prefix address.';
            if (inputModalIcon) inputModalIcon.textContent = 'edit';
            if (inputModalBtnText) inputModalBtnText.textContent = 'Apply Address';
            if (historySection) historySection.classList.add('hidden');
            if (inputModalField) inputModalField.classList.remove('hidden');
            if (inputModalAt) inputModalAt.classList.remove('hidden');
            if (domainSelect) { domainSelect.classList.remove('w-full'); domainSelect.classList.add('w-1/2'); }
        } else if (type === 'domain') {
            if (inputModalTitle) inputModalTitle.textContent = 'Domain Specific';
            if (inputModalDesc) inputModalDesc.textContent = 'Select a custom domain for your inbox.';
            if (inputModalIcon) inputModalIcon.textContent = 'domain';
            if (inputModalBtnText) inputModalBtnText.textContent = 'Generate Address';
            if (historySection) historySection.classList.add('hidden');
            if (inputModalField) inputModalField.classList.add('hidden');
            if (inputModalAt) inputModalAt.classList.add('hidden');
            if (domainSelect) { domainSelect.classList.remove('w-1/2'); domainSelect.classList.add('w-full'); }
        } else if (type === 'recovery') {
            if (inputModalTitle) inputModalTitle.textContent = 'Vault Records';
            if (inputModalDesc) inputModalDesc.textContent = 'Switch back to an earlier active mailbox.';
            if (inputModalIcon) inputModalIcon.textContent = 'history';
            if (inputModalBtnText) inputModalBtnText.textContent = 'Load Record';

            if (historySection && historyList) {
                historySection.classList.remove('hidden');
                let history = JSON.parse(localStorage.getItem('temp_mail_history') || '[]');
                if (history.length === 0) {
                    historyList.innerHTML = '<p class="text-xs text-slate-400 italic">No history found on this device.</p>';
                } else {
                    historyList.innerHTML = history.map(email => `
                        <button onclick="recoverFromHistory('${email}')" class="w-full text-left px-3 py-2 rounded-lg text-xs font-medium truncate flex items-center justify-between group transition-all mb-1">
                            <span class="truncate">${email}</span>
                            <span class="material-symbols-outlined text-xs">restore</span>
                        </button>
                    `).join('');
                }
            }
        }

        inputModal.classList.remove('hidden');
        setTimeout(() => {
            inputModal.classList.remove('opacity-0');
            if (inputModal.firstElementChild) inputModal.firstElementChild.classList.remove('translate-y-full', 'md:scale-95');
        }, 10);
        if (inputModalField) setTimeout(() => inputModalField.focus(), 300);
    }

    window.recoverFromHistory = function (email) {
        if (emailInputText) emailInputText.textContent = email;
        saveEmail(email);
        knownEmailIds.clear();
        renderEmails([]);
        fetchEmails();
        closeInputModalHandler();
    };

    function closeInputModalHandler() {
        if (!inputModal) return;
        inputModal.classList.add('opacity-0');
        if (inputModal.firstElementChild) inputModal.firstElementChild.classList.add('translate-y-full', 'md:scale-95');
        setTimeout(() => inputModal.classList.add('hidden'), 300);
    }

    function submitInputModal() {
        let cleanAlias;
        if (inputModalField && !inputModalField.classList.contains('hidden')) {
            const alias = inputModalField.value.trim().toLowerCase();

            if (!alias) {
                if (inputModalError) {
                    const txt = inputModalError.querySelector('.error-text');
                    if (txt) txt.textContent = "Please enter a username.";
                    inputModalError.classList.remove('hidden');
                }
                return;
            }

            cleanAlias = alias.replace(/[^a-z0-9_.-]/g, '');
            if (alias !== cleanAlias) {
                if (inputModalError) {
                    const txt = inputModalError.querySelector('.error-text');
                    if (txt) txt.textContent = "Use lowercase alphanumeric characters (_ . -)";
                    inputModalError.classList.remove('hidden');
                }
                return;
            }
        } else {
            cleanAlias = generateRandomString(8);
        }

        const domain = domainSelect ? domainSelect.value : 'bbinl.site';
        const newEmail = `${cleanAlias}@${domain}`;
        if (emailInputText) emailInputText.textContent = newEmail;
        saveEmail(newEmail);
        knownEmailIds.clear();
        renderEmails([]);
        fetchEmails();

        closeInputModalHandler();
    }

    if (closeInputModal) closeInputModal.addEventListener('click', closeInputModalHandler);
    if (inputModalSubmit) inputModalSubmit.addEventListener('click', submitInputModal);
    if (inputModalField) {
        inputModalField.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') submitInputModal();
        });
    }

    // --- Action Listeners ---
    if (copyBtn) {
        copyBtn.addEventListener('click', () => {
            if (!emailInputText) return;
            navigator.clipboard.writeText(emailInputText.textContent).then(() => {
                if (!toast) return;
                toast.classList.remove('opacity-0', 'pointer-events-none', '-translate-y-4');
                setTimeout(() => {
                    toast.classList.add('opacity-0', 'pointer-events-none', '-translate-y-4');
                }, 2500);
            });
        });
    }

    if (generateBtn) generateBtn.addEventListener('click', generateNewEmail);
    if (mobileRefreshBtn) mobileRefreshBtn.addEventListener('click', generateNewEmail);
    if (mobileGenerateBtn) mobileGenerateBtn.addEventListener('click', generateNewEmail);

    if (manualRefreshBtn) {
        manualRefreshBtn.addEventListener('click', () => {
            if (manualRefreshBtn.firstElementChild) manualRefreshBtn.firstElementChild.classList.add('animate-spin');
            fetchEmails();
            setTimeout(() => {
                if (manualRefreshBtn.firstElementChild) manualRefreshBtn.firstElementChild.classList.remove('animate-spin');
            }, 1000);
        });
    }

    if (customBtn) customBtn.addEventListener('click', () => openInputModal('custom'));
    if (domainGenerateBtn) domainGenerateBtn.addEventListener('click', () => openInputModal('domain'));

    document.querySelectorAll('.recovery-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            openInputModal('recovery');
        });
    });

    if (privacyNotice && closePrivacyBtn) {
        if (!localStorage.getItem('privacy_dismissed')) {
            privacyNotice.classList.remove('hidden');
        }
        closePrivacyBtn.addEventListener('click', () => {
            localStorage.setItem('privacy_dismissed', '1');
            privacyNotice.classList.add('hidden');
        });
    }

    // Custom Domain Operations
    if (customDomainBtn) {
        customDomainBtn.addEventListener('click', () => {
            const randomAlias = generateRandomString(12);
            const domain = domainSelect ? domainSelect.value : 'bbinl.site';
            const forwardAddr = `${randomAlias}@${domain}`;
            if (forwardingAddressCode) forwardingAddressCode.textContent = forwardAddr;

            if (customDomainModal) {
                customDomainModal.classList.remove('hidden');
                setTimeout(() => {
                    customDomainModal.classList.remove('opacity-0');
                    if (customDomainModal.firstElementChild) customDomainModal.firstElementChild.classList.remove('scale-95');
                }, 10);
            }
        });
    }

    const closeCustomDomainHandler = () => {
        if (!customDomainModal) return;
        customDomainModal.classList.add('opacity-0');
        if (customDomainModal.firstElementChild) customDomainModal.firstElementChild.classList.add('scale-95');
        setTimeout(() => customDomainModal.classList.add('hidden'), 300);
    };

    if (closeCustomDomainModal) closeCustomDomainModal.addEventListener('click', closeCustomDomainHandler);
    if (startTrackingBtn) {
        startTrackingBtn.addEventListener('click', () => {
            if (forwardingAddressCode && emailInputText) {
                const addr = forwardingAddressCode.textContent;
                emailInputText.textContent = addr;
                saveEmail(addr);
                knownEmailIds.clear();
                renderEmails([]);
                fetchEmails();
            }
            closeCustomDomainHandler();
        });
    }

    if (copyForwardBtn) {
        copyForwardBtn.addEventListener('click', () => {
            if (!forwardingAddressCode) return;
            navigator.clipboard.writeText(forwardingAddressCode.textContent).then(() => {
                const originalIcon = copyForwardBtn.innerHTML;
                copyForwardBtn.innerHTML = '<span class="material-symbols-outlined text-xs">done</span>';
                setTimeout(() => copyForwardBtn.innerHTML = originalIcon, 2000);
            });
        });
    }

    // Profile Nav Integration
    if (profileNavBtn) {
        profileNavBtn.addEventListener('click', () => {
            if (localStorage.getItem('supabase_token')) {
                window.location.href = '/dashboard';
            } else if (loginModal) {
                loginModal.classList.remove('hidden');
            }
        });
    }

    function handleAuth(url) {
        if (!authEmail || !authPass) return;
        const email = authEmail.value.trim();
        const password = authPass.value;

        if (authError) authError.classList.add('hidden');
        if (authSuccess) authSuccess.classList.add('hidden');

        if (!email || !password) {
            if (authError) {
                const msg = authError.querySelector('.msg');
                if (msg) msg.textContent = "Email and password required";
                authError.classList.remove('hidden');
            }
            return;
        }

        fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        })
        .then(res => res.json())
        .then(data => {
            if (data.error) {
                if (authError) {
                    const msg = authError.querySelector('.msg');
                    if (msg) msg.textContent = data.error;
                    authError.classList.remove('hidden');
                }
            } else {
                localStorage.setItem('supabase_token', data.session);
                if (authSuccess) {
                    const msg = authSuccess.querySelector('.msg');
                    if (msg) msg.textContent = "Authorized! Redirecting...";
                    authSuccess.classList.remove('hidden');
                }
                setTimeout(() => window.location.href = '/dashboard', 1000);
            }
        })
        .catch(() => {
            if (authError) {
                const msg = authError.querySelector('.msg');
                if (msg) msg.textContent = "Connection issue";
                authError.classList.remove('hidden');
            }
        });
    }

    if (authLoginBtn) authLoginBtn.addEventListener('click', () => handleAuth('/api/auth/login'));
    if (authSignupBtn) authSignupBtn.addEventListener('click', () => handleAuth('/api/auth/signup'));

    // Domain Loading
    const storedToken = localStorage.getItem('supabase_token');
    const reqHeaders = storedToken ? { 'Authorization': `Bearer ${storedToken}` } : {};

    fetch('/api/domains/public', { headers: reqHeaders })
        .then(r => r.json())
        .then(domains => {
            if (domainSelect && Array.isArray(domains) && domains.length > 0) {
                domainSelect.innerHTML = domains.map(d => `<option value="${d}" class="bg-white dark:bg-slate-900">${d}</option>`).join('');
                if (domains.length > 1 && domainGenerateBtn) {
                    domainGenerateBtn.classList.remove('hidden');
                }
            }
        })
        .catch(err => console.warn("Public domain load error:", err));

    // EML Downloader
    if (downloadEmlBtn) {
        downloadEmlBtn.addEventListener('click', () => {
            if (!currentViewingEmailId) return;
            const email = currentEmailsData[currentViewingEmailId];
            if (!email) return;

            let emlContent = `From: ${email.from}\r\n`;
            emlContent += `To: ${emailInputText ? emailInputText.textContent : ''}\r\n`;
            emlContent += `Subject: ${email.subject}\r\n`;
            emlContent += `Date: ${email.date}\r\n`;
            emlContent += `MIME-Version: 1.0\r\n`;
            emlContent += `Content-Type: text/html; charset=utf-8\r\n\r\n`;
            emlContent += email.html || email.snippet;

            const blob = new Blob([emlContent], { type: 'message/rfc822' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${(email.subject || 'email').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.eml`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        });
    }

    // Touch / Swipe Down Gestures for Mobile Sheets
    function attachSwipeDownDismiss(modalEl, closeFn) {
        if (!modalEl) return;
        let startY = 0;
        let currentY = 0;
        const panel = modalEl.querySelector('.glass-box, .bg-white') || modalEl.firstElementChild;

        if (!panel) return;

        panel.addEventListener('touchstart', (e) => {
            startY = e.touches[0].clientY;
        }, { passive: true });

        panel.addEventListener('touchmove', (e) => {
            currentY = e.touches[0].clientY;
            const diff = currentY - startY;
            if (diff > 0 && panel.scrollTop === 0) {
                panel.style.transform = `translateY(${diff}px)`;
            }
        }, { passive: true });

        panel.addEventListener('touchend', () => {
            const diff = currentY - startY;
            panel.style.transform = '';
            if (diff > 120) {
                closeFn();
            }
            startY = 0;
            currentY = 0;
        });
    }

    attachSwipeDownDismiss(inputModal, closeInputModalHandler);
    attachSwipeDownDismiss(emailModal, () => {
        if (!emailModal) return;
        emailModal.classList.add('opacity-0');
        if (emailModal.firstElementChild) emailModal.firstElementChild.classList.add('scale-95');
        setTimeout(() => emailModal.classList.add('hidden'), 300);
    });

    // Boot App
    initializeEmail();
});
