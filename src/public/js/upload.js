// Upload panel. When the server requires upload auth, the upload is signed with a
// Blossom (kind 24242) event through a NIP-07 extension (window.nostr). The event
// is bound to the file's sha256 and expires after 5 minutes. No key ever touches this page.
document.addEventListener('DOMContentLoaded', () => {
  const input = document.getElementById('uploadFile');
  const button = document.getElementById('uploadButton');
  const result = document.getElementById('uploadResult');
  if (!input || !button || !result) return;

  const show = (text) => { result.textContent = text; };

  const toHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

  const toBase64 = (text) => {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  };

  const signUpload = async (file) => {
    if (!window.nostr || typeof window.nostr.signEvent !== 'function') return null;
    const sha256 = toHex(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
    const now = Math.floor(Date.now() / 1000);
    const event = await window.nostr.signEvent({
      kind: 24242,
      created_at: now,
      tags: [['t', 'upload'], ['x', sha256], ['expiration', String(now + 300)], ['server', location.hostname.toLowerCase()]],
      content: 'Upload ' + file.name,
    });
    return 'Nostr ' + toBase64(JSON.stringify(event));
  };

  button.addEventListener('click', async () => {
    const file = input.files && input.files[0];
    if (!file) { show('Choose a file first.'); return; }
    button.disabled = true;
    try {
      let auth = null;
      try {
        auth = await signUpload(file);
      } catch {
        show('Signing was cancelled or failed.');
        return;
      }
      const form = new FormData();
      form.append('file', file, file.name);
      const headers = auth ? { Authorization: auth } : {};
      const res = await fetch('/upload', { method: 'POST', body: form, headers });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        show('Uploaded. CID: ' + data.cid);
      } else if ((res.status === 401) && !auth) {
        show('This server only accepts signed uploads. Install a Nostr signer extension (NIP-07) and try again.');
      } else {
        show('Upload failed: ' + (data.error || res.status));
      }
    } catch {
      show('Upload failed.');
    } finally {
      button.disabled = false;
    }
  });
});
