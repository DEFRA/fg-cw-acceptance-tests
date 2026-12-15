import { expect, test } from '@playwright/test'
import { getCaseworkingUrl } from '../support/serviceUrls.js'
import { signInToCaseworking } from './support/caseworking-auth.js'
import { submitGrantApplication } from './support/gas-api.js'

const caseworkingUrl = getCaseworkingUrl()

async function openCaseworkWithNewApplication(page, request) {
  const { clientRef } = await submitGrantApplication(
    request,
    'frps-private-beta'
  )
  await signInToCaseworking(page)
  await page.goto(caseworkingUrl)
  const caseLink = page.getByRole('link', { name: clientRef, exact: true })
  await expect(caseLink).toBeVisible({ timeout: 60000 })

  return { clientRef, caseLink }
}

async function selectCaseAndAssign(page, clientRef) {
  const row = page.locator('tbody tr').filter({
    has: page.getByRole('link', { name: clientRef, exact: true })
  })
  await row.locator('input[type="radio"]').check()
  await page.getByRole('button', { name: 'Assign', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Assign' })).toBeVisible()
  return row
}

async function selectRandomAssignee(page) {
  const options = page.locator('select#assignedUserId option:not([value=""])')
  const optionCount = await options.count()
  expect(optionCount).toBeGreaterThan(0)
  const option = options.nth(Math.floor(Math.random() * optionCount))
  const value = await option.getAttribute('value')
  const label = (await option.innerText()).trim()
  await page.locator('#assignedUserId').selectOption(value)
  return label
}

async function completeTask(page, taskName, outcome, comment = taskName) {
  await page.getByRole('link', { name: taskName, exact: true }).click()
  const radio = page.getByRole('radio', { name: outcome, exact: true })
  await radio.check()
  const conditionalComment = page.locator(
    `#conditional-${await radio.getAttribute('id')} textarea`
  )
  if (await conditionalComment.count()) {
    await conditionalComment.fill(comment)
  }
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
}

async function completeSfiReview(page) {
  for (const taskName of [
    'Check customer details',
    'Review land parcel rule checks',
    'Check if any land parcels are within an SSSI',
    'Check payment amount',
    'Review scheme budget as a finance officer'
  ]) {
    await completeTask(page, taskName, 'Accept')
  }
}

test.describe('All Cases workflows', () => {
  test('shows a submitted case and its received timeline entry', async ({
    page,
    request
  }) => {
    const { caseLink } = await openCaseworkWithNewApplication(page, request)
    await expect(
      page.locator('[data-testid="defra-heading-service-name"]')
    ).toHaveText('Manage rural grant applications')
    await caseLink.click()
    await expect(page.getByTestId('stage-heading')).toHaveText('Tasks')
    await expect(
      page.getByRole('heading', { name: 'Application review tasks' })
    ).toBeVisible()

    await page.getByRole('link', { name: 'Timeline', exact: true }).click()
    await expect(page.locator('.timeline__item')).toContainText('Case received')
  })

  test('searches for a submitted case by its client reference', async ({
    page,
    request
  }) => {
    const { clientRef } = await openCaseworkWithNewApplication(page, request)
    await page.locator('#search').fill(clientRef)
    await page.getByRole('button', { name: 'Search', exact: true }).click()

    await expect(
      page.getByRole('link', { name: clientRef, exact: true })
    ).toBeVisible()
  })

  test('assigns a case to a caseworker and records the assignment in the timeline', async ({
    page,
    request
  }) => {
    const { clientRef } = await openCaseworkWithNewApplication(page, request)
    await selectCaseAndAssign(page, clientRef)
    const assignee = await selectRandomAssignee(page)
    const note = `Playwright assignment ${Date.now()}`
    await page.locator('#notes').fill(note)
    await page.getByRole('button', { name: 'Assign', exact: true }).click()

    await expect(
      page.locator('.govuk-notification-banner__content')
    ).toContainText(`Case ${clientRef} has been assigned to ${assignee}`)
    await expect(
      page.locator('tbody tr').filter({
        has: page.getByRole('link', { name: clientRef, exact: true })
      })
    ).toContainText(assignee)

    await page.getByRole('link', { name: clientRef, exact: true }).click()
    await page.getByRole('link', { name: 'Timeline', exact: true }).click()
    const assignedTimelineItem = page
      .locator('.timeline__item')
      .filter({ hasText: 'Case assigned' })
    await expect(assignedTimelineItem).toContainText('Case assigned')
    await expect(assignedTimelineItem).toContainText(assignee)
    await page.getByRole('link', { name: 'View note', exact: true }).click()
    await expect(page.locator('tbody')).toContainText(note)
  })

  test('unassigns a caseworker from a case', async ({ page, request }) => {
    const { clientRef } = await openCaseworkWithNewApplication(page, request)
    await selectCaseAndAssign(page, clientRef)
    await selectRandomAssignee(page)
    await page.getByRole('button', { name: 'Assign', exact: true }).click()

    await selectCaseAndAssign(page, clientRef)
    await page.locator('#assignedUserId').selectOption('')
    await page.getByRole('button', { name: 'Assign', exact: true }).click()
    await expect(
      page.locator('.govuk-notification-banner__content')
    ).toContainText(`Case ${clientRef} has been assigned to Not assigned`)
    await expect(
      page.locator('tbody tr').filter({
        has: page.getByRole('link', { name: clientRef, exact: true })
      })
    ).toContainText('Not assigned')
  })

  test('validates and saves a general case note', async ({ page, request }) => {
    const { clientRef } = await openCaseworkWithNewApplication(page, request)
    await page.getByRole('link', { name: clientRef, exact: true }).click()
    await page.getByRole('link', { name: 'Notes', exact: true }).click()
    await page.getByRole('link', { name: 'Add note', exact: true }).click()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('[role="alert"]')).toContainText(
      'You must add a note'
    )

    const note = `Playwright note ${Date.now()}`
    await page.locator('#text').fill(note)
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('tbody')).toContainText(note)
    await expect(page.locator('tbody')).toContainText('General')
  })

  test('requires a decision and explanation before confirming a case outcome', async ({
    page,
    request
  }) => {
    const { clientRef } = await openCaseworkWithNewApplication(page, request)
    await page.getByRole('link', { name: clientRef, exact: true }).click()
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await page.getByRole('button', { name: 'Confirm', exact: true }).click()
    await expect(page.locator('[role="alert"]')).toContainText(
      'Choose an option'
    )

    await page.locator('input[value="REJECT_APPLICATION"]').check()
    await page.getByRole('button', { name: 'Confirm', exact: true }).click()
    await expect(page.locator('[role="alert"]')).toContainText(
      'Explain this decision is required'
    )

    await page.locator('input[value="PUT_ON_HOLD"]').check()
    await page.getByRole('button', { name: 'Confirm', exact: true }).click()
    await expect(page.locator('[role="alert"]')).toContainText(
      'Explain this decision is required'
    )
  })

  test('requires a task outcome before confirming each review task', async ({
    page,
    request
  }) => {
    const { clientRef } = await openCaseworkWithNewApplication(page, request)
    await page.getByRole('link', { name: clientRef, exact: true }).click()
    await page.getByRole('button', { name: 'Start', exact: true }).click()

    for (const taskName of [
      'Check customer details',
      'Review land parcel rule checks',
      'Check if any land parcels are within an SSSI',
      'Check payment amount',
      'Review scheme budget as a finance officer'
    ]) {
      await page.getByRole('link', { name: taskName, exact: true }).click()
      await page.getByRole('button', { name: 'Confirm', exact: true }).click()
      await expect(page.locator('[role="alert"]')).toContainText(
        'Choose an option'
      )
      await page
        .getByRole('link', { name: 'Cancel and return', exact: true })
        .click()
    }
  })

  test('shows non-accepted task outcomes without marking the tasks accepted', async ({
    page,
    request
  }) => {
    const { clientRef } = await openCaseworkWithNewApplication(page, request)
    await page.getByRole('link', { name: clientRef, exact: true }).click()
    await page.getByRole('button', { name: 'Start', exact: true }).click()

    const outcomes = [
      [
        'Check customer details',
        'Request information from customer',
        'Information requested'
      ],
      [
        'Review land parcel rule checks',
        'Pause for internal investigation',
        'Internal investigation'
      ],
      [
        'Check if any land parcels are within an SSSI',
        'Cannot complete',
        'Cannot complete'
      ]
    ]

    for (const [taskName, outcome] of outcomes) {
      await page.getByRole('link', { name: taskName, exact: true }).click()
      const radio = page.getByRole('radio', { name: outcome, exact: true })
      await radio.check()
      const conditionalComment = page.locator(
        `#conditional-${await radio.getAttribute('id')} textarea`
      )
      if (await conditionalComment.count()) {
        await conditionalComment.fill(taskName)
      }
      await page.getByRole('button', { name: 'Confirm', exact: true }).click()
    }

    for (const [taskName, , expectedStatus] of outcomes) {
      const task = page
        .locator('[data-testid="taskList-li"]')
        .filter({ hasText: taskName })
      await expect(task.locator('.govuk-task-list__status')).toContainText(
        expectedStatus
      )
    }
  })

  test('does not allow opening a review task before starting the case', async ({
    page,
    request
  }) => {
    const { clientRef } = await openCaseworkWithNewApplication(page, request)
    await page.getByRole('link', { name: clientRef, exact: true }).click()
    await page
      .getByRole('link', { name: 'Check customer details', exact: true })
      .click()

    await expect(page.getByText('Outcome', { exact: true })).toHaveCount(0)
  })

  test('completes review tasks and shows the offered agreement details', async ({
    page,
    request
  }) => {
    const { clientRef } = await openCaseworkWithNewApplication(page, request)
    await page.getByRole('link', { name: clientRef, exact: true }).click()
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await completeSfiReview(page)
    await page.getByRole('radio', { name: 'Approve', exact: true }).check()
    const approvalComment = page.locator('#APPROVE_APPLICATION-comment')
    if (await approvalComment.count()) {
      await approvalComment.fill('Application reviewed and approved')
    }
    await page.getByRole('button', { name: 'Confirm', exact: true }).click()
    const agreementsLink = page.getByRole('link', {
      name: 'Agreements',
      exact: true
    })
    await expect
      .poll(
        async () => {
          await page.reload()
          return agreementsLink.isVisible()
        },
        {
          timeout: 60000,
          intervals: [1000],
          message: 'Agreements link did not appear after repeated page reloads'
        }
      )
      .toBe(true)
    await page
      .getByRole('link', { name: 'Back to applications', exact: true })
      .click()

    const caseRow = page
      .locator('tbody tr')
      .filter({ has: page.getByRole('link', { name: clientRef, exact: true }) })
    await expect(caseRow.locator('td').nth(-2)).toContainText(
      'Agreement drafted',
      { timeout: 30000 }
    )
    await page.getByRole('link', { name: clientRef, exact: true }).click()
    await page.getByRole('link', { name: 'Agreements', exact: true }).click()

    await expect(
      page.getByRole('heading', { name: 'Funding agreement' })
    ).toBeVisible()
    await expect(page.locator('dl')).toContainText('Offered')
    await expect(page.locator('dl')).toContainText('Not accepted')
    await expect(page.locator('dl')).toContainText('Not started')
  })

  test('requires a note when confirming a task outcome', async ({
    page,
    request
  }) => {
    const { clientRef } = await openCaseworkWithNewApplication(page, request)
    await page.getByRole('link', { name: clientRef, exact: true }).click()
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await page
      .getByRole('link', { name: 'Check customer details', exact: true })
      .click()
    await page.getByRole('radio', { name: 'Accept', exact: true }).check()
    await page.getByRole('button', { name: 'Confirm', exact: true }).click()

    await expect(page.locator('[role="alert"]')).toContainText(
      'Explain this outcome is required'
    )
  })

  test('opens the land parcel calculations page', async ({ page, request }) => {
    const { clientRef } = await openCaseworkWithNewApplication(page, request)
    await page.getByRole('link', { name: clientRef, exact: true }).click()
    await page.getByRole('link', { name: 'Calculations', exact: true }).click()

    await expect(
      page.getByRole('heading', { name: 'Land parcel calculations' })
    ).toBeVisible()
  })
})
