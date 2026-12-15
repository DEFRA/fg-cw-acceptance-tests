function getEnvironment() {
  return process.env.ENVIRONMENT || 'dev'
}

export function getCaseworkingUrl() {
  if (process.env.CASEWORKING_URL) {
    const url = process.env.CASEWORKING_URL.replace(/\/+$/, '')
    return url.endsWith('/cases') ? url : `${url}/cases`
  }

  const environment = getEnvironment()

  if (environment === 'localhost') {
    return 'http://localhost:3000/cases'
  }

  return `https://fg-cw-frontend.${environment}.cdp-int.defra.cloud/cases`
}

export function getGrantsUrl() {
  return `${getGrantsBaseUrl()}/pigs-might-fly/start`
}

export function getAgreementUrl() {
  return `${getGrantsBaseUrl()}/agreement`
}

function getGrantsBaseUrl() {
  if (process.env.GRANTS_UI_URL) {
    return process.env.GRANTS_UI_URL.replace(/\/+$/, '')
  }

  const environment = getEnvironment()
  if (environment === 'localhost') {
    return 'http://localhost:3000'
  }

  return `https://grants-ui.${environment}.cdp-int.defra.cloud`
}
