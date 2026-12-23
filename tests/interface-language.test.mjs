import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const source = readFileSync('lib/i18n/private.ts', 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const exports = {}
compileFunction(outputText, ['exports'])(exports)
const { translators } = exports

test('La llengua interna manté els noms i els valors originals', () => {
  assert.equal(translators.ca('Contingut'), 'Contingut')
  assert.equal(translators.es('Contingut'), 'Contenido')
  assert.equal(translators.en('Contingut'), 'Content')
  assert.equal(translators['oc-aranes']('Contingut'), 'Contengut')
  assert.equal(translators.en('Vols eliminar “{name}”?', { name: 'Contingut $&' }), 'Delete “Contingut $&”?')
  assert.equal(translators.es('Tens {n} vídeos que necessiten revisió', { n: 3 }), 'Tienes 3 vídeos que necesitan revisión')
  assert.equal(translators.en('Text sense traducció'), 'Text sense traducció')
})

test('Els textos literals de tr tenen tres traduccions i conserven els camps', () => {
  const keys = new Set()
  const fields = text => (text.match(/\{\w+\}/g) ?? []).sort()
  const dictionary = ts.createSourceFile('private.ts', source, ts.ScriptTarget.Latest)
  function checkEntry(node) {
    if (ts.isPropertyAssignment(node) && ts.isArrayLiteralExpression(node.initializer)) {
      const key = node.name.text
      keys.add(key)
      assert.equal(node.initializer.elements.length, 3, key)
      for (const translation of node.initializer.elements) {
        assert.ok(translation.text.trim(), key)
        assert.deepEqual(fields(translation.text), fields(key), key)
      }
    }
    ts.forEachChild(node, checkEntry)
  }
  checkEntry(dictionary)
  for (const name of readdirSync('app', { recursive: true })) {
    if (!name.endsWith('.tsx')) continue
    const text = readFileSync(join('app', name), 'utf8')
    if (!text.includes('useTranslation')) continue
    function checkCall(node) {
      if (ts.isCallExpression(node) && node.expression.text === 'tr' && ts.isStringLiteral(node.arguments[0])) {
        const key = node.arguments[0].text
        assert.ok(keys.has(key), name + ' · ' + key)
      }
      ts.forEachChild(node, checkCall)
    }
    checkCall(ts.createSourceFile(name, text, ts.ScriptTarget.Latest))
  }
})
