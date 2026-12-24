import { readFileSync, appendFileSync } from 'node:fs'

const packages = ['sql.js', 'react', 'react-dom', 'scheduler', 'lucide-react', '@fontsource-variable/manrope']
const licenses = packages
  .map((name) => name + '\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8'))
  .join('\n\n')
appendFileSync('dist/index.html', '\n<!--\n' + licenses.replaceAll('-->', '-- >') + '\n-->\n')
