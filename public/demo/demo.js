/* global document */
const search = document.querySelector('input')
const rows = document.querySelectorAll('[data-item]')
const buttons = document.querySelectorAll('[data-filter]')
function filterRows() {
  const query = search.value.trim().toLowerCase()
  const status = document.querySelector('[aria-pressed="true"]')?.dataset.filter || ''
  let count = 0
  for (const row of rows) {
    const content = row.dataset.node || row.textContent
    const match = content.toLowerCase().includes(query) && content.includes(status)
    row.toggleAttribute('hidden', !match)
    if (match) count++
  }
  document.querySelector('#empty').hidden = count > 0
}
search.addEventListener('input', filterRows)
for (const button of buttons) {
  button.addEventListener('click', () => {
    for (const item of buttons) item.setAttribute('aria-pressed', String(button === item))
    filterRows()
  })
}
