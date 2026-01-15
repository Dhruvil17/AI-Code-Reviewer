/**
 * n8n Code Node: Step 3 - Format for Bitbucket (OPTIMIZED)
 * 
 * Handles batched AI responses (multiple reviews per response)
 * Extracts all issues and creates individual Bitbucket comments
 */

const items = $input.all();
const commentsToPost = [];

for (const item of items) {
  const data = item.json;
  
  // Get the AI response
  let aiText = data.output || data.response || data.text || 
               data.message?.content || data.content || '';
  
  if (typeof aiText === 'object') {
    aiText = JSON.stringify(aiText);
  }
  
  // Clean up markdown code blocks
  aiText = aiText.replace(/```json\n?/gi, '').replace(/```\n?/g, '').trim();
  
  // Parse AI response
  let aiResponse;
  try {
    aiResponse = JSON.parse(aiText);
  } catch (e) {
    const jsonMatch = aiText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        aiResponse = JSON.parse(jsonMatch[0]);
      } catch (e2) {
        continue;
      }
    } else {
      continue;
    }
  }
  
  // Handle batched response format
  const reviews = aiResponse.reviews || [aiResponse];
  const originalChunks = data.chunks || [];
  
  for (const review of reviews) {
    if (!review.hasIssues || !review.issues?.length) continue;
    
    // Find the matching original chunk for file path
    const chunkIndex = (review.sectionIndex || 1) - 1;
    const originalChunk = originalChunks[chunkIndex] || {};
    const filePath = review.filePath || originalChunk.filePath;
    
    if (!filePath) continue;
    
    for (const issue of review.issues) {
      const severity = issue.severity || 'HIGH';
      const icon = severity === 'CRITICAL' ? '🚨' : '⚠️';
      
      let comment = `**${icon} ${severity}**: ${issue.title || 'Issue Found'}\n\n`;
      comment += `${issue.description || 'See code for details.'}\n`;
      
      if (issue.suggestion) {
        comment += `\n**Suggested Fix:**\n\`\`\`\n${issue.suggestion}\n\`\`\`\n`;
      }
            
      // Determine line number
      const lineNumber = issue.line || originalChunk.endLine || review.line || 1;
      
      // Skip invalid comments (Bitbucket will reject these with 400)
      if (!lineNumber || lineNumber <= 0 || !filePath || filePath.trim() === '') {
        console.log(`Skipping invalid comment: line=${lineNumber}, path=${filePath}`);
        continue;
      }
      
      // Create the Bitbucket payload
      const bitbucketPayload = {
        content: { raw: comment },
        inline: {
          to: lineNumber,
          path: filePath
        }
      };
      
      commentsToPost.push({
        json: {
          bitbucketPayload: bitbucketPayload,
          requestBody: JSON.stringify(bitbucketPayload),
          severity: severity,
          filePath: filePath,
          lineNumber: lineNumber
        }
      });
    }
  }
}

// Return results
if (commentsToPost.length === 0) {
  return [{
    json: {
      noIssues: true,
      message: "✅ No issues found in this PR!"
    }
  }];
}

// Add summary info to first item
commentsToPost[0].json.totalComments = commentsToPost.length;

return commentsToPost;