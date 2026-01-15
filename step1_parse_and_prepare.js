/**
 * n8n Code Node: Step 1 - Parse Diff & Prepare AI Prompts (COMBINED)
 * 
 * Handles PRs with 10,000+ lines efficiently!
 * Creates batches and prepares AI prompts in ONE step
 */

// ============ CONFIGURATION ============
const SKIP_PATTERNS = [
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  '.gitignore',
  'package.json',
  '.env',
  '.min.js',
  '.min.css',
  '.map',
  '.svg',
  '.png',
  '.jpg',
  '.ico',
  '.woff',
  '.ttf',
  'node_modules/',
  '/dist/',
  '/build/',
  '/coverage/',
  '/.next/',
  '/vendor/'
];

const MIN_LINES = 5;
const MAX_CHUNKS = 500;
const MAX_FILES = 200;
const CHUNKS_PER_AI_BATCH = 10;
const MAX_LINES_PER_CHUNK = 50;
const MAX_HUNKS_PER_FILE = 50;
const PRIORITY_EXTENSIONS = ['js', 'ts', 'jsx', 'tsx', 'py', 'java', 'go', 'rb', 'php', 'vue', 'svelte'];

// ========================================

function getDiffText() {
  const input = $input.first().json;
  if (typeof input === 'string') return input;
  if (input.body) return input.body;
  if (input.data) return input.data;
  if (input.content) return input.content;
  return JSON.stringify(input);
}

function shouldSkip(filePath) {
  if (!filePath) return true;
  return SKIP_PATTERNS.some(pattern => filePath.includes(pattern));
}

function getFilePriority(filePath) {
  const ext = filePath.split('.').pop()?.toLowerCase();
  const priorityIndex = PRIORITY_EXTENSIONS.indexOf(ext);
  return priorityIndex === -1 ? 100 : priorityIndex;
}

function parseDiff(diffText) {
  const results = [];
  const sections = diffText.split(/(?=diff --git)/);
  
  let filesProcessed = 0;
  
  for (const section of sections) {
    if (!section.trim()) continue;
    if (filesProcessed >= MAX_FILES) break;
    
    const pathMatch = section.match(/diff --git a\/(.*?) b\/(.*?)[\r\n]/);
    if (!pathMatch) continue;
    
    const filePath = pathMatch[2];
    if (shouldSkip(filePath)) continue;
    if (section.includes('deleted file')) continue;
    
    filesProcessed++;
    
    const hunkPattern = /@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/g;
    let hunkMatch;
    const hunks = [];
    
    while ((hunkMatch = hunkPattern.exec(section)) !== null) {
      hunks.push({
        startLine: parseInt(hunkMatch[1]),
        lineCount: parseInt(hunkMatch[2] || '1'),
        index: hunkMatch.index,
        header: hunkMatch[0]
      });
    }
    
    for (let i = 0; i < Math.min(hunks.length, MAX_HUNKS_PER_FILE); i++) {
      const hunk = hunks[i];
      const startIdx = hunk.index + hunk.header.length;
      const endIdx = (i + 1 < hunks.length) ? hunks[i + 1].index : section.length;
      const hunkContent = section.substring(startIdx, endIdx);
      
      const lines = hunkContent.split('\n');
      const addedLines = [];
      let currentLine = hunk.startLine;
      
      for (const line of lines) {
        if (line.startsWith('+') && !line.startsWith('+++')) {
          addedLines.push({ lineNumber: currentLine, content: line.substring(1) });
          currentLine++;
        } else if (line.startsWith('-')) {
          // skip
        } else if (!line.startsWith('\\')) {
          currentLine++;
        }
      }
      
      if (addedLines.length >= MIN_LINES) {
        for (let j = 0; j < addedLines.length; j += MAX_LINES_PER_CHUNK) {
          const chunkLines = addedLines.slice(j, j + MAX_LINES_PER_CHUNK);
          
          if (chunkLines.length >= MIN_LINES) {
            results.push({
              filePath: filePath,
              startLine: chunkLines[0].lineNumber,
              endLine: chunkLines[chunkLines.length - 1].lineNumber,
              code: chunkLines.map(l => l.content).join('\n'),
              linesChanged: chunkLines.length,
              fileExtension: filePath.split('.').pop() || 'txt',
              priority: getFilePriority(filePath)
            });
          }
        }
      }
    }
  }
  
  return results;
}

function createAIPrompt(chunks, batchId, totalBatches, bestPractices = []) {
  let codeReviewSections = '';
  
  chunks.forEach((chunk, index) => {
    codeReviewSections += `
### CODE SECTION ${index + 1}
- **File**: \`${chunk.filePath}\`
- **Lines**: ${chunk.startLine} to ${chunk.endLine}
- **Language**: ${chunk.fileExtension}

\`\`\`${chunk.fileExtension}
${chunk.code}
\`\`\`

---
`;
  });

  // Add best practices as reference context (not strict rules)
  let practicesContext = '';
  if (bestPractices && bestPractices.length > 0) {
    practicesContext = `\n## 📚 TEAM'S CODING BEST PRACTICES (Priority Reference)\n\nOur team prioritizes these coding standards. Please check for these issues first:\n\n`;
    
    bestPractices.forEach(rule => {
      practicesContext += `- **${rule['Rule Name']}** [${rule.Priority}]: ${rule.Description}\n`;
    });
    
    practicesContext += `\n💡 **Note**: These are our priority areas, but please also flag any other significant issues you find.\n\n`;
  }
  
  return `You are an expert senior software engineer and code reviewer with deep expertise across multiple tech stacks. Review these ${chunks.length} code sections from a Pull Request.

${codeReviewSections}
${practicesContext}

## YOUR TASK
Review EACH code section and identify **only the most important issues** that truly need to be fixed.

**Quality Guidelines:**
- Only report CRITICAL or HIGH severity issues
- Skip minor style issues, subjective preferences, and things that work acceptably
- Each issue should be actionable and have real impact
- If code is acceptable (even if not perfect), don't comment

**Review Approach:**
- **First Priority**: Check against the "TEAM'S CODING BEST PRACTICES" listed above (focus on Critical/High priority rules)
- **Also Important**: Flag critical bugs, security vulnerabilities, or major performance problems
- **Skip**: Minor improvements, style nitpicks, low-impact suggestions
- Be selective - quality over quantity

## RESPONSE FORMAT (JSON ONLY - NO MARKDOWN)
{
  "reviews": [
    {
      "sectionIndex": 1,
      "filePath": "path/to/file.js",
      "hasIssues": true,
      "issues": [
        {
          "severity": "CRITICAL",
          "line": 45,
          "title": "Using var instead of let/const",
          "description": "Replace 'var count = 0' with 'let count = 0' or 'const count = 0'. var has function scope issues that can lead to security vulnerabilities."
        }
      ]
    },
    {
      "sectionIndex": 2,
      "filePath": "path/to/other.js",
      "hasIssues": false,
      "issues": []
    }
  ]
}

SEVERITY: Only use CRITICAL or HIGH
- CRITICAL: Security vulnerabilities, bugs that will crash, data loss risks, critical best practice violations
- HIGH: Performance problems, important best practice violations, bugs that cause incorrect behavior
- Include exact line number where issue occurs
- Be specific about what to fix and why
- Provide actionable suggestions

Remember: Be highly selective. Only report what truly needs developer attention.

Respond with valid JSON only, no explanation.`;
}

// ============ EXECUTE ============
try {
  // Try to get best practices from Google Sheets (optional)
  let bestPractices = [];
  try {
    const sheetsData = $('Code Best Practices').all();
    if (sheetsData && sheetsData.length > 0) {
      bestPractices = sheetsData.map(item => item.json);
      // Filter Critical and High priority for focused review
      bestPractices = bestPractices.filter(rule => 
        rule.Priority === 'Critical' || rule.Priority === 'High'
      );
    }
  } catch (e) {
    // Google Sheets not available - continue without it
  }
  
  const diffText = getDiffText();
  let chunks = parseDiff(diffText);
  
  if (chunks.length === 0) {
    return [{
      json: {
        noFilesToReview: true,
        message: "No code files to review"
      }
    }];
  }
  
  // Sort by priority and limit
  chunks.sort((a, b) => a.priority - b.priority);
  if (chunks.length > MAX_CHUNKS) {
    chunks = chunks.slice(0, MAX_CHUNKS);
  }
  
  // Group chunks by file to keep file context together
  const fileGroups = {};
  chunks.forEach(chunk => {
    if (!fileGroups[chunk.filePath]) {
      fileGroups[chunk.filePath] = [];
    }
    fileGroups[chunk.filePath].push(chunk);
  });
  
  // Create batches ensuring files stay together
  const results = [];
  let currentBatch = [];
  let currentBatchChunkCount = 0;
  
  for (const filePath in fileGroups) {
    const fileChunks = fileGroups[filePath];
    
    // If adding this file would exceed batch size AND we already have chunks, start new batch
    if (currentBatchChunkCount > 0 && currentBatchChunkCount + fileChunks.length > CHUNKS_PER_AI_BATCH) {
      // Push current batch
      results.push({
        json: {
          batchId: results.length + 1,
          totalBatches: 0, // Will update later
          chunks: currentBatch,
          chunkCount: currentBatch.length,
          practicesCount: bestPractices.length,
          aiPrompt: createAIPrompt(currentBatch, results.length + 1, 0, bestPractices)
        }
      });
      
      // Start new batch
      currentBatch = [];
      currentBatchChunkCount = 0;
    }
    
    // Add all chunks from this file to current batch
    currentBatch.push(...fileChunks);
    currentBatchChunkCount += fileChunks.length;
  }
  
  // Push final batch if it has chunks
  if (currentBatch.length > 0) {
    results.push({
      json: {
        batchId: results.length + 1,
        totalBatches: 0, // Will update later
        chunks: currentBatch,
        chunkCount: currentBatch.length,
        practicesCount: bestPractices.length,
        aiPrompt: createAIPrompt(currentBatch, results.length + 1, 0, bestPractices)
      }
    });
  }
  
  // Update totalBatches in all results
  const totalBatches = results.length;
  results.forEach(result => {
    result.json.totalBatches = totalBatches;
  });
  
  return results;
  
} catch (error) {
  return [{
    json: { error: true, message: error.message }
  }];
}
