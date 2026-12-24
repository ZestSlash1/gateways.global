/** localStorage key for the viewer's light/dark choice. */
export const THEME_STORAGE_KEY = 'dispatch-theme'

/**
 * Runs inline in <head> before first paint, so there is no light flash:
 * dark unless the viewer picked light.
 */
export const THEME_INIT_SCRIPT = `try{if(localStorage.getItem('${THEME_STORAGE_KEY}')!=='light')document.documentElement.classList.add('dark')}catch(e){document.documentElement.classList.add('dark')}`
