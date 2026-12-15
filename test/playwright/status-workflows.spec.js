import { expect, test } from '@playwright/test'
import { signInToCaseworking } from './support/caseworking-auth.js'
import {
  expectGrantStatus,
  getGrantStatus,
  submitGrantApplication
} from './support/gas-api.js'
import { getCaseworkingUrl } from '../support/serviceUrls.js'

const caseworkingUrl = getCaseworkingUrl()

async function waitForControlAfterReload(page, locator, description) {
  await expect
    .poll(
      async () => {
        if (await locator.isVisible()) {
          return true
        }
        await page.reload()
        return locator.isVisible()
      },
      {
        timeout: 60000,
        intervals: [1000],
        message: `${description} did not appear after page reloads`
      }
    )
    .toBe(true)
}

async function openSubmittedCase(page, clientRef) {
  await expect(
    page.getByRole('link', { name: clientRef, exact: true })
  ).toBeVisible({ timeout: 60000 })
  await page.getByRole('link', { name: clientRef, exact: true }).click()
}

async function chooseDecision(page, code, comment = `#${code}-comment`) {
  const decision = page.locator(`input[type="radio"][value="${code}"]`)
  await waitForControlAfterReload(page, decision, `Decision ${code}`)
  await decision.check()
  const commentField = page.getByRole('textbox').first()
  if ((await commentField.count()) > 0) {
    await expect(commentField).toBeVisible({ timeout: 5000 })
    await commentField.fill(comment)
  }
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
}

async function startCase(page) {
  await page.getByRole('button', { name: 'Start', exact: true }).click()
}

async function completeTask(page, taskName, outcome) {
  const taskLink = page.getByRole('link', { name: taskName, exact: true })
  await waitForControlAfterReload(page, taskLink, `Task "${taskName}"`)
  await taskLink.click()
  const radio = page.getByRole('radio', { name: outcome, exact: true })
  await radio.check()
  const comment = page.locator(
    `#conditional-${await radio.getAttribute('id')} textarea`
  )
  if (await comment.count()) {
    await comment.fill(taskName)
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

async function waitForSfiAgreementDrafted(page, request, clientRef) {
  const recalculateButton = page.getByRole('button', {
    name: 'Run calculations again',
    exact: true
  })
  await expect(recalculateButton).toBeVisible({ timeout: 30000 })
  const expectedStatus = {
    phase: 'PRE_AWARD',
    stage: 'REVIEW_OFFER',
    status: 'AGREEMENT_DRAFTED',
    grantCode: 'frps-private-beta'
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const currentStatus = await getGrantStatus(
      request,
      'frps-private-beta',
      clientRef
    )
    if (
      currentStatus.phase === expectedStatus.phase &&
      currentStatus.stage === expectedStatus.stage &&
      currentStatus.status === expectedStatus.status
    ) {
      await page.reload()
      return
    }

    await recalculateButton.click()
    try {
      await expectGrantStatus(
        request,
        'frps-private-beta',
        clientRef,
        expectedStatus,
        20000
      )
      await page.reload()
      return
    } catch (error) {
      if (attempt === 2) {
        throw error
      }
    }
  }
}

test.describe('Grant application status workflows', () => {
  test('moves an SFI application from received through hold, resume, and withdrawal', async ({
    page,
    request
  }) => {
    const { clientRef } = await submitGrantApplication(
      request,
      'frps-private-beta'
    )
    await expectGrantStatus(request, 'frps-private-beta', clientRef, {
      phase: 'PRE_AWARD',
      stage: 'REVIEW_APPLICATION',
      status: 'APPLICATION_RECEIVED',
      grantCode: 'frps-private-beta'
    })

    await signInToCaseworking(page)
    await page.goto(caseworkingUrl)
    await openSubmittedCase(page, clientRef)
    await startCase(page)
    await expectGrantStatus(request, 'frps-private-beta', clientRef, {
      phase: 'PRE_AWARD',
      stage: 'REVIEW_APPLICATION',
      status: 'IN_REVIEW',
      grantCode: 'frps-private-beta'
    })

    await chooseDecision(page, 'PUT_ON_HOLD')
    await expectGrantStatus(request, 'frps-private-beta', clientRef, {
      phase: 'PRE_AWARD',
      stage: 'REVIEW_APPLICATION',
      status: 'ON_HOLD',
      grantCode: 'frps-private-beta'
    })

    await chooseDecision(page, 'RESUME')
    await expectGrantStatus(request, 'frps-private-beta', clientRef, {
      phase: 'PRE_AWARD',
      stage: 'REVIEW_APPLICATION',
      status: 'IN_REVIEW',
      grantCode: 'frps-private-beta'
    })

    await chooseDecision(page, 'WITHDRAW_APPLICATION')
    await expectGrantStatus(request, 'frps-private-beta', clientRef, {
      phase: 'PRE_AWARD',
      stage: 'REVIEW_APPLICATION',
      status: 'APPLICATION_WITHDRAWN',
      grantCode: 'frps-private-beta'
    })
  })

  test('generates a Woodland agreement and sends it to the applicant', async ({
    page,
    request
  }) => {
    const { clientRef } = await submitGrantApplication(request, 'woodland')
    await signInToCaseworking(page)
    await page.goto(caseworkingUrl)
    await openSubmittedCase(page, clientRef)
    await startCase(page)
    await chooseDecision(page, 'ACTION_APPROVE_APPLICATION')

    await expectGrantStatus(request, 'woodland', clientRef, {
      phase: 'PHASE_PRE_AWARD',
      stage: 'STAGE_PREPARING_AGREEMENT',
      status: 'STATUS_AGREEMENT_READY_FOR_APPLICANT',
      grantCode: 'woodland'
    })

    const notifyAgreementLink = page.getByRole('link', {
      name: 'Notify customer that draft agreement is ready',
      exact: true
    })
    await expect
      .poll(
        async () => {
          if (await notifyAgreementLink.isVisible()) {
            return true
          }
          await page.reload()
          return notifyAgreementLink.isVisible()
        },
        {
          timeout: 60000,
          intervals: [1000],
          message:
            'Agreement notification task did not appear after page reloads'
        }
      )
      .toBe(true)
    await notifyAgreementLink.click()
    await page.getByLabel('Sent to customer', { exact: true }).check()
    await page
      .getByRole('textbox', { name: 'Explanation', exact: true })
      .fill('CRM reference 123456')
    await page.getByRole('button', { name: 'Confirm', exact: true }).click()

    const agreementSentComment = page.getByRole('textbox', {
      name: 'Explain this decision',
      exact: true
    })
    if (await agreementSentComment.isVisible().catch(() => false)) {
      await agreementSentComment.fill('Action Confirm Agreement Sent')
    }
    await page
      .getByRole('button', { name: 'Confirm agreement sent', exact: true })
      .click()
    await expect(page.getByText('Agreement with applicant')).toBeVisible()
    await expectGrantStatus(request, 'woodland', clientRef, {
      phase: 'PHASE_PRE_AWARD',
      stage: 'STAGE_AGREEMENT_WITH_APPLICANT',
      status: 'STATUS_AGREEMENT_OFFERED',
      grantCode: 'woodland'
    })
  })

  test('returns a Woodland application to the customer', async ({
    page,
    request
  }) => {
    const { clientRef } = await submitGrantApplication(request, 'woodland')
    await signInToCaseworking(page)
    await page.goto(caseworkingUrl)
    await openSubmittedCase(page, clientRef)
    await startCase(page)
    await chooseDecision(page, 'ACTION_RETURN_TO_CUSTOMER')
    await page
      .getByRole('radio', {
        name: 'Yes, return the application to customer',
        exact: true
      })
      .check()
    await page.getByRole('button', { name: 'Confirm', exact: true }).click()

    await expect(page.getByTestId('stage-heading')).toHaveText(
      'Returned to customer'
    )
    await expectGrantStatus(request, 'woodland', clientRef, {
      phase: 'PHASE_PRE_AWARD',
      stage: 'STAGE_APPLICATION_AMENDMENT',
      status: 'STATUS_RETURNED_TO_CUSTOMER',
      grantCode: 'woodland'
    })
  })

  test('rejects an SFI application after review', async ({ page, request }) => {
    const { clientRef } = await submitGrantApplication(
      request,
      'frps-private-beta'
    )
    await signInToCaseworking(page)
    await page.goto(caseworkingUrl)
    await openSubmittedCase(page, clientRef)
    await startCase(page)
    await completeSfiReview(page)
    await chooseDecision(page, 'APPROVE_APPLICATION')
    await waitForSfiAgreementDrafted(page, request, clientRef)

    await chooseDecision(page, 'REJECT_APPLICATION')
    await expectGrantStatus(request, 'frps-private-beta', clientRef, {
      phase: 'PRE_AWARD',
      stage: 'REVIEW_OFFER',
      status: 'APPLICATION_REJECTED',
      grantCode: 'frps-private-beta'
    })
  })

  test('withdraws an SFI application after an agreement is offered', async ({
    page,
    request
  }) => {
    const { clientRef } = await submitGrantApplication(
      request,
      'frps-private-beta'
    )
    await signInToCaseworking(page)
    await page.goto(caseworkingUrl)
    await openSubmittedCase(page, clientRef)
    await startCase(page)
    await completeSfiReview(page)
    await chooseDecision(page, 'APPROVE_APPLICATION')
    await waitForSfiAgreementDrafted(page, request, clientRef)
    await completeTask(page, 'Check draft funding agreement', 'Confirm')
    await completeTask(
      page,
      'Notify customer that agreement is ready',
      'Confirm'
    )
    await chooseDecision(page, 'AGREEMENT_SENT')

    await expectGrantStatus(request, 'frps-private-beta', clientRef, {
      phase: 'PRE_AWARD',
      stage: 'CUSTOMER_AGREEMENT_REVIEW',
      status: 'AGREEMENT_OFFERED',
      grantCode: 'frps-private-beta'
    })

    await chooseDecision(page, 'WITHDRAW_APPLICATION')
    await expectGrantStatus(request, 'frps-private-beta', clientRef, {
      phase: 'PRE_AWARD',
      stage: 'CUSTOMER_AGREEMENT_REVIEW',
      status: 'APPLICATION_WITHDRAWN',
      grantCode: 'frps-private-beta'
    })
  })
})
