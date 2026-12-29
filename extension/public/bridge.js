// Roda só no painel publicado: o botão Conversar passa a usar a aba do WhatsApp que já está aberta.
document.addEventListener('click', (e) => {
  const link = e.target.closest?.('a[href^="https://web.whatsapp.com/send?"]')
  // extensão recarregada (sem id) ou clique com Ctrl/Shift: o link segue como sempre
  if (!link || !e.isTrusted || !chrome.runtime?.id || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return
  e.preventDefault()
  const url = new URL(link.href)
  const fallback = () => window.open(link.href, '_blank', 'noreferrer')
  chrome.runtime
    .sendMessage({ type: 'crm:goto', phone: url.searchParams.get('phone'), text: url.searchParams.get('text') || '' })
    .then((r) => { if (r?.error) fallback() }, fallback)
})
