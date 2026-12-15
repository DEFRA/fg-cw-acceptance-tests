import { getCaseworkingUrl } from '../../support/serviceUrls.js'
import {
  getCaseworkerCredentials,
  getGrantsCredentials
} from '../../support/credentialsHelper.js'

const microsoftLoginHosts = ['login.microsoftonline.com', 'login.live.com']

function isMicrosoftLogin(url) {
  return microsoftLoginHosts.some((host) => url.includes(host))
}

export async function signInToCaseworking(page, role = 'writer') {
  const { username, password } = getCaseworkerCredentials(role)
  const caseworkingUrl = getCaseworkingUrl()
  console.info(`[Caseworking auth] Opening ${caseworkingUrl}`)
  await page.goto(caseworkingUrl)

  const usernameInput = page.locator('#i0116')
  const passwordInput = page.locator('#i0118')
  const continueButton = page.locator('#idSIButton9')
  const staySignedInPrompt = page.getByText('Stay signed in?', { exact: false })

  for (
    let attempt = 0;
    attempt < 5 && isMicrosoftLogin(page.url());
    attempt++
  ) {
    const screen = await Promise.race([
      usernameInput
        .waitFor({ state: 'visible', timeout: 30000 })
        .then(() => 'username'),
      passwordInput
        .waitFor({ state: 'visible', timeout: 30000 })
        .then(() => 'password'),
      staySignedInPrompt
        .waitFor({ state: 'visible', timeout: 30000 })
        .then(() => 'stay-signed-in'),
      page
        .waitForURL((url) => !isMicrosoftLogin(url.href), { timeout: 30000 })
        .then(() => 'redirected')
    ]).catch(() => 'unknown')

    console.info(`[Caseworking auth] Entra screen: ${screen}`)

    if (screen === 'username') {
      await usernameInput.fill(username)
      await continueButton.click()
    } else if (screen === 'password') {
      await passwordInput.fill(password)
      await continueButton.click()
    } else if (screen === 'stay-signed-in') {
      await continueButton.click()
    } else if (screen === 'redirected') {
      break
    } else {
      throw new Error(
        `Entra login reached an unsupported screen at ${page.url()}. ` +
          'Check for an account picker, MFA prompt, or consent screen.'
      )
    }
  }

  await page.waitForURL(
    (url) => !isMicrosoftLogin(url.href) && url.pathname.includes('/cases'),
    { timeout: 30000 }
  )
  console.info('[Caseworking auth] Reached the Caseworking cases page')
}

export async function signInToGrants(page, applicationUrl) {
  const { username, password } = getGrantsCredentials()
  await page.goto(applicationUrl)

  const usernameInput = page.locator('#crn')
  if (!(await usernameInput.isVisible().catch(() => false))) {
    return
  }

  await usernameInput.fill(username)
  await page.locator('#password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((url) => !url.href.includes('login'), {
    timeout: 15000
  })
}
