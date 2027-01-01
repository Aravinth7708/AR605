import { readFile, writeFile } from 'node:fs/promises'
import { build } from 'vite'

// A portable, read-only storefront with no account server.
export async function standalone(output) {
  const result = await build({
    logLevel:'warn',
    build:{write:false,assetsInlineLimit:10_000_000,cssCodeSplit:false,modulePreload:false}
  })
  const asset = ext => result.output.find(file=>file.fileName.endsWith(ext))
  const script = asset('.js').code.replaceAll('</script>', '<\\/script>')
  const template = await readFile('index.html','utf8')
  const html = template.replace('</head>',()=>'<style>'+asset('.css').source+'</style></head>')
    .replace(/<script[^>]+><\/script>/,()=>'<script type="module">'+script+'</script>')
  await writeFile(output,html)
}
if (import.meta.main) await standalone('AR605-FASHION.html')
