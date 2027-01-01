export async function request(path, method = 'GET', body) {
  let response, data
  try {
    response = await fetch('/api/'+path, {
      method, credentials:'same-origin', cache:'no-store',
      headers:method === 'GET' ? {} : {'Content-Type':'application/json','X-AR605':'1'},
      body:body && JSON.stringify(body),
    })
    data = await response.json()
  } catch {
    throw new Error('Cannot reach the AR605 server. Check your connection and try again.')
  }
  if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed.'), {status:response.status})
  return data
}
