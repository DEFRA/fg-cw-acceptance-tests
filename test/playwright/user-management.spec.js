import { expect, test } from '@playwright/test'
import { getCaseworkingUrl } from '../support/serviceUrls.js'
import { getCaseworkerCredentials } from '../support/credentialsHelper.js'
import { signInToCaseworking } from './support/caseworking-auth.js'
import { submitGrantApplication } from './support/gas-api.js'

const caseworkingAdminUrl = new URL('/admin', getCaseworkingUrl()).toString()

async function openAdminSection(page, section) {
  await page.goto(caseworkingAdminUrl)
  await expect(
    page.getByRole('heading', { name: 'Users and roles' })
  ).toBeVisible()
  await page.getByRole('link', { name: section, exact: true }).click()
}

async function captureRandomUser(page, currentUsername) {
  const rows = page.getByRole('table').getByRole('row')
  await rows.nth(1).waitFor({ state: 'visible', timeout: 30000 })
  const rowCount = await rows.count()
  const users = []
  const otherUsers = []

  for (let index = 1; index < rowCount; index++) {
    const row = rows.nth(index)
    const name = (await row.getByRole('rowheader').innerText()).trim()
    const cells = row.getByRole('cell')
    const email = (await cells.nth(0).innerText()).trim()
    const lastLogin = (await cells.nth(1).innerText()).trim()

    const user = { row, name, email, lastLogin }
    users.push(user)
    if (email.toLowerCase() !== currentUsername.toLowerCase()) {
      otherUsers.push(user)
    }
  }

  if (users.length === 0) {
    throw new Error('No users found in the users list')
  }

  const candidates = otherUsers.length > 0 ? otherUsers : users
  return candidates[Math.floor(Math.random() * candidates.length)]
}

async function findUserByEmail(page, email) {
  const rows = page.getByRole('table').getByRole('row')
  await rows.nth(1).waitFor({ state: 'visible', timeout: 30000 })

  for (let index = 1; index < (await rows.count()); index++) {
    const row = rows.nth(index)
    const rowEmail = (await row.getByRole('cell').nth(0).innerText())
      .trim()
      .toLowerCase()

    if (rowEmail === email.trim().toLowerCase()) {
      return row
    }
  }

  throw new Error(`No user found with email "${email}"`)
}

async function submitForm(page) {
  await page.locator('button[type="submit"]').click()
}

async function expectPageError(page, message) {
  await expect(page.locator('body')).toContainText(message)
}

test.describe('Casework user management', () => {
  test('shows a selected user details page', async ({ page }) => {
    const { username } = getCaseworkerCredentials('writer')
    await signInToCaseworking(page)
    await openAdminSection(page, 'Manage users')

    const user = await captureRandomUser(page, username)
    await user.row.getByRole('link').click()

    await expect(
      page.getByRole('heading', { name: `${user.name} details` })
    ).toBeVisible()
    await expect(
      page
        .locator('dt')
        .filter({ hasText: 'Email' })
        .locator('xpath=following-sibling::dd[1]')
    ).toHaveText(user.email)
    await expect(
      page
        .locator('dt')
        .filter({ hasText: 'Last login' })
        .locator('xpath=following-sibling::dd[1]')
    ).toBeVisible()
  })

  test('shows the selected user roles on the role update page', async ({
    page
  }) => {
    const { username } = getCaseworkerCredentials('writer')
    await signInToCaseworking(page)
    await openAdminSection(page, 'Manage users')

    const user = await captureRandomUser(page, username)
    await user.row.getByRole('link').click()
    const rolesSummary = page
      .locator('dt')
      .filter({ hasText: 'Manage grants roles' })
      .locator('xpath=following-sibling::dd[1]')
    const rolesText = (await rolesSummary.innerText()).trim()
    const expectedRoles = rolesText
      .split('\n')
      .map((role) => role.replace(/,$/, '').trim())
      .filter(Boolean)

    await page.getByRole('button', { name: 'Update roles' }).click()
    await expect(
      page.getByRole('heading', { name: `${user.name} roles` })
    ).toBeVisible()

    const selectedRoles = await page
      .locator('input[name="roles"]:checked')
      .evaluateAll((inputs) => inputs.map((input) => input.value))
    expect(selectedRoles.sort()).toEqual(expectedRoles.sort())
  })

  test('creates a role with valid data', async ({ page }) => {
    await signInToCaseworking(page)
    await openAdminSection(page, 'Manage roles')
    await page.getByRole('button', { name: 'Create role' }).click()

    const roleCode = `PW_${Date.now().toString(36).toUpperCase()}`
    const description = `Playwright role ${Date.now()}`
    await page.locator('#code').fill(roleCode)
    await page.locator('#description').fill(description)
    await page.locator('#assignable').check()
    await submitForm(page)

    const roleRow = page.locator('tbody tr').filter({
      has: page.getByRole('link', { name: roleCode, exact: true })
    })
    await expect(roleRow).toContainText(description)
    await expect(roleRow.locator('td').nth(1)).toHaveText('Yes')
  })

  test('reports errors for blank and invalid role values', async ({ page }) => {
    await signInToCaseworking(page)
    await openAdminSection(page, 'Manage roles')
    await page.getByRole('button', { name: 'Create role' }).click()
    await submitForm(page)

    await expectPageError(page, 'Enter a role code')
    await expectPageError(page, 'Enter a role description')
    await expectPageError(page, 'Select whether the role is assignable')

    await page.locator('#code').fill('_BAD&')
    await page.locator('#description').fill('Invalid role validation')
    await page.locator('#assignable').check()
    await submitForm(page)

    await expectPageError(
      page,
      "Code can only contain letters, numbers and '_' (underscores)"
    )
    await expectPageError(page, "Code cannot start with '_' (underscore).")
  })

  test('reports errors for a blank new user', async ({ page }) => {
    await signInToCaseworking(page)
    await openAdminSection(page, 'Manage users')
    await page.getByRole('button', { name: 'Create user' }).click()
    await submitForm(page)

    await expectPageError(page, 'Enter a name')
    await expectPageError(page, 'Enter an email address')
  })

  test('rejects an already registered email address', async ({ page }) => {
    const { username } = getCaseworkerCredentials('writer')
    await signInToCaseworking(page)
    await openAdminSection(page, 'Manage users')

    const user = await captureRandomUser(page, username)
    await page.getByRole('button', { name: 'Create user' }).click()
    await page.locator('#name').fill(`Playwright ${Date.now()}`)
    await page.locator('#email').fill(user.email)
    await submitForm(page)

    await expectPageError(page, 'A user with this email address already exists')
  })

  test('requires a role description and saves a valid replacement', async ({
    page
  }) => {
    await signInToCaseworking(page)
    await openAdminSection(page, 'Manage roles')

    const roleLink = page.locator('table tbody tr th a').first()
    const roleCode = (await roleLink.innerText()).trim()
    await roleLink.click()
    await page.locator('#description').fill('')
    await submitForm(page)
    await expectPageError(page, 'Enter a role description')

    const updatedDescription = `Playwright update ${Date.now()}`
    await page.locator('#description').fill(updatedDescription)
    await submitForm(page)

    const roleRow = page.locator('tbody tr').filter({
      has: page.getByRole('link', { name: roleCode, exact: true })
    })
    await expect(roleRow.locator('td').nth(0)).toHaveText(updatedDescription)
  })

  test('reader cannot open user management', async ({ page }) => {
    await signInToCaseworking(page, 'reader')
    await page.goto(caseworkingAdminUrl)

    await expect(
      page.getByRole('heading', { name: 'You do not have access to this page' })
    ).toBeVisible()
    await expect(page.locator('body')).toContainText(
      'If you think you should have access, contact your manager.'
    )
  })

  test('a non-assignable role is unavailable when editing a user', async ({
    page
  }) => {
    const { username } = getCaseworkerCredentials('writer')
    await signInToCaseworking(page, 'admin')
    await openAdminSection(page, 'Manage roles')

    let roleCode
    try {
      const rows = page.getByRole('table').getByRole('row')
      await rows.nth(1).waitFor({ state: 'visible', timeout: 30000 })
      for (let index = 1; index < (await rows.count()); index++) {
        const row = rows.nth(index)
        if ((await row.getByRole('cell').last().innerText()).trim() === 'Yes') {
          const roleLink = row.getByRole('link')
          roleCode = (await roleLink.innerText()).trim()
          await roleLink.click()
          break
        }
      }

      if (!roleCode) {
        throw new Error('No assignable role found')
      }

      await page.locator('#assignable-2').check()
      await submitForm(page)
      await openAdminSection(page, 'Manage users')

      const writerRow = await findUserByEmail(page, username)
      await writerRow.getByRole('link').click()
      await page.getByRole('button', { name: 'Update roles' }).click()
      await expect(
        page.locator(`input[name="roles"][value="${roleCode}"]`)
      ).toHaveCount(0)
    } finally {
      if (roleCode && !page.isClosed()) {
        await page.goto(caseworkingAdminUrl)
        await page
          .getByRole('link', { name: 'Manage roles', exact: true })
          .click()
        const roleRow = page.getByRole('row').filter({
          has: page.getByRole('link', { name: roleCode, exact: true })
        })
        await roleRow.getByRole('link', { name: roleCode, exact: true }).click()
        await page.locator('#assignable').check()
        await submitForm(page)
      }
    }
  })

  test('admin cannot start or view calculations for a submitted case', async ({
    page,
    request
  }) => {
    const { clientRef } = await submitGrantApplication(
      request,
      'frps-private-beta'
    )
    await signInToCaseworking(page, 'admin')
    await page.goto(getCaseworkingUrl())
    const applicationLink = page.getByRole('link', {
      name: clientRef,
      exact: true
    })
    await expect(applicationLink).toBeVisible({ timeout: 60000 })
    await applicationLink.click()

    await expect(
      page.getByRole('button', { name: 'Start', exact: true })
    ).toHaveCount(0)
    await page.getByRole('link', { name: 'Application', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'Application' })
    ).toBeVisible()
    await page.getByRole('link', { name: 'Calculations', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'You do not have access to this page' })
    ).toBeVisible()
  })
})
