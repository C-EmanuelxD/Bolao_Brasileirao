import { SITE, nav } from './comum.mjs'

const pagina = await nav.newPage()
await pagina.goto(`${SITE}/entrar`, { timeout: 60_000 })
await pagina.getByRole('button', { name: 'Entrar' }).waitFor({ timeout: 60_000 })
await nav.close()
