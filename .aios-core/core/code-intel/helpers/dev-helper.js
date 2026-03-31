'use strict';

const { getEnricher, getClient, isCodeIntelAvailable } = require('../index');

// Limiares de nível de risco baseados no raio de explosão (contagem de referências)
const RISK_THRESHOLDS = {
  LOW_MAX: 4,       // 0-4 refs = BAIXO
  MEDIUM_MAX: 15,   // 5-15 refs = MÉDIO
                     // >15 refs = ALTO
};

// Mínimo de referências para sugerir REUTILIZAÇÃO
const REUSE_MIN_REFS = 2;

/**
 * Helper interno para log seguro (evita crashes em ambientes restritos)
 * MELHORIA: Adicionado para que erros não passem silenciosamente.
 */
function _logWarning(operation, error) {
  console.warn(`[DevHelper] Alerta em ${operation}: ${error.message || error}`);
}

/**
 * Helper para extrair dica de símbolo do nome do arquivo.
 * MELHORIA: Busca mais inteligente.
 */
function _extractSymbolHint(fileName) {
  if (!fileName) return null;
  const base = fileName.replace(/\.(js|ts|jsx|tsx|py)$/, '');
  const name = base.split('/').pop();
  return name;
}

/**
 * DevHelper — Auxiliar de inteligência de código para tarefas do agente @dev.
 *
 * CORREÇÕES APLICADAS:
 * 1. Validação de inputs (previne processamento de lixo).
 * 2. Execução paralela (Promise.all) para performance.
 * 3. Log de erros ao invés de falha silenciosa.
 */

/**
 * Verifica duplicatas e código similar antes de escrever um novo arquivo.
 * Usado pelo IDS Gate G4.
 */
async function checkBeforeWriting(fileName, description) {
  // CORREÇÃO: Validação de entrada
  if (!fileName || !description) {
    return null;
  }

  if (!isCodeIntelAvailable()) {
    return null;
  }

  try {
    const enricher = getEnricher();
    const client = getClient();
    
    // CORREÇÃO: Rodar verificações em paralelo para ganhar velocidade
    const [dupes, nameRefs] = await Promise.all([
      enricher.detectDuplicates(description, { path: '.' }),
      client.findReferences(_extractSymbolHint(fileName))
    ]);

    const hasMatches = (dupes && dupes.matches && dupes.matches.length > 0) ||
      (nameRefs && nameRefs.length > 0);

    if (!hasMatches) {
      return null;
    }

    return {
      duplicates: dupes,
      references: nameRefs || [],
      suggestion: _formatSuggestion(dupes, nameRefs),
    };
  } catch (err) {
    // CORREÇÃO: Logar o erro em vez de engolir silenciosamente
    _logWarning('checkBeforeWriting', err);
    return null;
  }
}

/**
 * Sugere reutilização de um símbolo existente.
 */
async function suggestReuse(symbol) {
  // CORREÇÃO: Validação
  if (!symbol) return null;
  
  if (!isCodeIntelAvailable()) {
    return null;
  }

  try {
    const client = getClient();
    const [definition, refs] = await Promise.all([
      client.findDefinition(symbol),
      client.findReferences(symbol),
    ]);

    if (!definition && (!refs || refs.length === 0)) {
      return null;
    }

    const refCount = refs ? refs.length : 0;
    const suggestion = refCount > REUSE_MIN_REFS ? 'REUSE' : 'ADAPT';

    return {
      file: definition ? definition.file : (refs[0] ? refs[0].file : null),
      line: definition ? definition.line : (refs[0] ? refs[0].line : null),
      references: refCount,
      suggestion,
    };
  } catch (err) {
    _logWarning('suggestReuse', err);
    return null;
  }
}

/**
 * Obtém convenções de nomenclatura para um caminho.
 */
async function getConventionsForPath(targetPath) {
  // CORREÇÃO: Validação
  if (!targetPath) return null;

  if (!isCodeIntelAvailable()) {
    return null;
  }

  try {
    const enricher = getEnricher();
    return await enricher.getConventions(targetPath);
  } catch (err) {
    _logWarning('getConventionsForPath', err);
    return null;
  }
}

/**
 * Avalia o impacto de refatoração com raio de explosão e nível de risco.
 */
async function assessRefactoringImpact(files) {
  // CORREÇÃO: Validar array e conteúdo
  if (!files || !Array.isArray(files) || files.length === 0) return null;

  if (!isCodeIntelAvailable()) {
    return null;
  }

  try {
    const enricher = getEnricher();
    const impact = await enricher.assessImpact(files);

    if (!impact) {
      return null;
    }

    return {
      blastRadius: impact.blastRadius,
      riskLevel: _calculateRiskLevel(impact.blastRadius),
      references: impact.references,
      complexity: impact.complexity,
    };
  } catch (err) {
    _logWarning('assessRefactoringImpact', err);
    return null;
  }
}

// Funções privadas auxiliares mantidas igual...

function _formatSuggestion(dupes, nameRefs) {
  const parts = [];

  if (dupes && dupes.matches && dupes.matches.length > 0) {
    parts.push(`Encontrada(s) ${dupes.matches.length} correspondência(s) similar(es) na base de código`);
    const firstMatch = dupes.matches[0];
    if (firstMatch.file) {
      parts.push(`Mais próxima: ${firstMatch.file}${firstMatch.line ? ':' + firstMatch.line : ''}`);
    }
  }

  if (nameRefs && nameRefs.length > 0) {
    parts.push(`Símbolo já referenciado em ${nameRefs.length} local(is)`);
    const firstRef = nameRefs[0];
    if (firstRef.file) {
      parts.push(`Primeira ref: ${firstRef.file}${firstRef.line ? ':' + firstRef.line : ''}`);
    }
  }

  parts.push('Considere REUSE ou ADAPT antes de criar novo código (IDS Article IV-A)');

  return parts.join('. ') + '.';
}

function _calculateRiskLevel(blastRadius) {
  if (blastRadius <= RISK_THRESHOLDS.LOW_MAX) {
    return 'LOW';
  }
  if (blastRadius <= RISK_THRESHOLDS.MEDIUM_MAX) {
    return 'MEDIUM';
  }
  return 'HIGH';
}

module.exports = {
  checkBeforeWriting,
  suggestReuse,
  getConventionsForPath,
  assessRefactoringImpact,
  // Expostos para testes
  _formatSuggestion,
  _calculateRiskLevel,
  RISK_THRESHOLDS,
  REUSE_MIN_REFS,
};
