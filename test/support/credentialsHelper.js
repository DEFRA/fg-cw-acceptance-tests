export function getCaseworkerCredentials(role = 'writer') {
  const users = {
    admin: {
      username: process.env.ENTRA_ID_ADMIN_USER,
      password: process.env.ENTRA_ID_ADMIN_USER_PASSWORD,
      role: 'SA-FGCW ADMIN (Equal Experts)'
    },
    reader: {
      username: process.env.ENTRA_ID_READER_USER,
      password: process.env.ENTRA_ID_READER_USER_PASSWORD,
      role: 'fgcw reader (Equal Experts)'
    },
    writer: {
      username: process.env.ENTRA_ID_WRITER_USER,
      password: process.env.ENTRA_ID_WRITER_USER_PASSWORD,
      role: 'SA-FGCW WRITER (Equal Experts)'
    }
  }

  const selectedUser = users[role]

  if (!selectedUser?.username || !selectedUser.password) {
    throw new Error(`Missing credentials for Caseworking role: ${role}`)
  }

  return {
    username: selectedUser.username,
    password: selectedUser.password,
    role: selectedUser.role
  }
}

export function getGrantsCredentials() {
  const username = process.env.DEFRA_ID_GRANTS_USER
  const password = process.env.DEFRA_ID_GRANTS_PASSWORD

  if (!username || !password) {
    throw new Error('Missing Grants credentials')
  }

  return { username, password }
}
