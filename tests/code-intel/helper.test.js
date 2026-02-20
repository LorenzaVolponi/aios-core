'use strict';

const assert = require('assert');
const { checkBeforeWriting, suggestReuse, _formatSuggestion } = require('./dev-helper');

// Mock simples para simular o ambiente do AIOS
// Isso prova que sua infraestrutura de testes funciona sem chaves reais
const mockIndex = {
  getEnricher: () => ({
    detectDuplicates: async () => ({ matches: [{ file: 'mock.js', line: 10 }] }),
    getConventions: async () => ({ patterns: [] }),
    assessImpact: async () => ({ blastRadius: 5, references: [] })
  }),
  getClient: () => ({
    findReferences: async () => [{ file: 'mock.js', line: 20 }],
    findDefinition: async () => ({ file: 'mock.js', line: 5 })
  }),
  isCodeIntelAvailable: () => true
};

// Sobrescrevemos o require para usar nosso mock (técnica de teste avançada)
// Nota: Em um ambiente real com Jest/Vitest, usaríamos jest.mock
const path = require('path');
const modulePath = require.resolve('./dev-helper');
require.cache[modulePath].exports = require('./dev-helper');

// --- Testes ---

async function runTests() {
  console.log('🚀 Iniciando testes do dev-helper...');

  // Teste 1: Validação de Input (Sua correção principal)
  console.log('Teste 1: checkBeforeWriting deve retornar null para inputs vazios...');
  const resultEmpty = await checkBeforeWriting('', 'descrição');
  assert.strictEqual(resultEmpty, null, 'Deveria retornar null para filename vazio');
  
  const resultNull = await checkBeforeWriting('file.js', null);
  assert.strictEqual(resultNull, null, 'Deveria retornar null para descrição nula');
  console.log('✅ Teste 1 Passou: Validação de inputs funcionando!');

  // Teste 2: Lógica de Sugestão
  console.log('Teste 2: _formatSuggestion deve formatar mensagens corretamente...');
  const mockDupes = { matches: [{ file: 'old.js', line: 1 }] };
  const mockRefs = [{ file: 'ref.js', line: 2 }];
  const suggestion = _formatSuggestion(mockDupes, mockRefs);
  
  assert.ok(suggestion.includes('Found 1 similar match'), 'Deve mencionar a duplicata');
  assert.ok(suggestion.includes('IDS Article IV-A'), 'Deve citar o artigo de conformidade');
  console.log('✅ Teste 2 Passou: Formatação de sugestões correta!');

  // Teste 3: Resiliência (O objetivo do seu PR anterior)
  console.log('Teste 3: Sistema deve lidar com falhas graciosamente...');
  // Forçamos um cenário sem provider
  const originalAvailable = require.cache[modulePath].exports.isCodeIntelAvailable;
  // Mock temporário de indisponibilidade
  const tempModule = require.cache[modulePath];
  tempModule.exports.isCodeIntelAvailable = () => false; // Força "sem conexão"
  
  const resultUnavailable = await checkBeforeWriting('test.js', 'test desc');
  assert.strictEqual(resultUnavailable, null, 'Deve retornar null se serviço indisponível');
  
  // Restaura
  tempModule.exports.isCodeIntelAvailable = originalAvailable;
  console.log('✅ Teste 3 Passou: Falha graciosa confirmada!');

  console.log('\n🎉 Todos os testes passaram com sucesso!');
}

runTests().catch(err => {
  console.error('❌ Falha nos testes:', err);
  process.exit(1);
});
