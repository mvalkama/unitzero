export const settings = { smoothTurn: true, comfortVignette: false, levelHorizon: false, god: false, glide: true, music: true };
try { Object.assign(settings, JSON.parse(localStorage.getItem('mechtest') ?? '{}')); } catch { /* */ }
export const saveSettings = () => { try { localStorage.setItem('mechtest', JSON.stringify(settings)); } catch { /* */ } };
