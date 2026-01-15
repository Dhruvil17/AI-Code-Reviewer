# 🤖 AI Code Reviewer for Bitbucket PRs

> **Automated code reviews powered by AI** — Get intelligent, inline feedback on your pull requests in seconds!

---

## ✨ What Does It Do?

This n8n workflow automatically reviews your Bitbucket pull requests and posts **inline comments directly on specific code lines** — just like a human reviewer would!

```
👨‍💻 Developer creates PR → 🔍 AI analyzes code → 💬 Inline comments appear on exact lines
```

### 🎯 Key Features

- **Inline Comments** — Comments appear directly on the problematic lines, not as generic PR comments
- **Smart Diff Parsing** — Only reviews actual code changes, ignores lock files and build artifacts  
- **Batch Processing** — Handles large PRs (10,000+ lines) efficiently
- **Severity Levels** — Issues marked as 🚨 CRITICAL or ⚠️ HIGH for easy prioritization
- **Custom Best Practices** — Optionally integrate your team's coding standards via Google Sheets

---

## 🏗️ Workflow Architecture

```
┌─────────────────────────┐
│   Bitbucket Trigger     │  ← PR created/updated
└───────────┬─────────────┘
            ▼
┌─────────────────────────┐
│   HTTP Request (GET)    │  ← Fetch PR diff
└───────────┬─────────────┘
            ▼
┌─────────────────────────┐
│   Parse & Prepare       │  ← step1_parse_and_prepare.js
│   (Code Node)           │     Parses diff, creates AI prompts
└───────────┬─────────────┘
            ▼
┌─────────────────────────┐
│   AI Agent (Gemini)     │  ← Reviews code sections
└───────────┬─────────────┘
            ▼
┌─────────────────────────┐
│   Format Comments       │  ← step2_format_comments.js
│   (Code Node)           │     Formats for Bitbucket API
└───────────┬─────────────┘
            ▼
┌─────────────────────────┐
│   IF (Has Issues?)      │
└─────┬───────────┬───────┘
      │           │
  Yes ▼       No  ▼
┌───────────┐  ┌──────┐
│ Post      │  │ Done │
│ Comments  │  └──────┘
└───────────┘
```

---

## 🚀 Quick Setup

### Prerequisites

- [n8n](https://n8n.io) instance (self-hosted or cloud)
- Bitbucket account with App Password
- Google Gemini API key

### Step 1: Configure Bitbucket Webhook

1. Go to your Bitbucket repository → **Settings** → **Webhooks**
2. Add webhook URL: `https://your-n8n-instance/webhook/your-webhook-id`
3. Select triggers: `pullrequest:created`, `pullrequest:updated`

### Step 2: Set Up n8n Workflow

| Node | Type | Configuration |
|------|------|---------------|
| **1. Trigger** | Webhook | Receives Bitbucket events |
| **2. Get Diff** | HTTP Request | `GET` Bitbucket diff API |
| **3. Parse & Prepare** | Code | Use `step1_parse_and_prepare.js` |
| **4. AI Agent** | Gemini | Model: `gemini-1.5-flash`, Temp: `0.1` |
| **5. Format Comments** | Code | Use `step2_format_comments.js` |
| **6. Check Issues** | IF | `{{ $json.noIssues !== true }}` |
| **7. Post Comment** | HTTP Request | `POST` to Bitbucket comments API |
| **8. Rate Limit** | Wait | 500ms between comments |

### Step 3: HTTP Request Configuration

**Get PR Diff:**
```
GET https://api.bitbucket.org/2.0/repositories/{workspace}/{repo}/pullrequests/{pr_id}/diff
Auth: Basic (username + App Password)
```

**Post Inline Comment:**
```
POST https://api.bitbucket.org/2.0/repositories/{workspace}/{repo}/pullrequests/{pr_id}/comments
Body: {{ $json.bitbucketPayload }}
```

---

## 📁 Files Included

| File | Purpose |
|------|---------|
| `step1_parse_and_prepare.js` | Parses git diff, filters files, creates AI prompts |
| `step2_format_comments.js` | Formats AI response into Bitbucket-compatible payloads |

### Smart Filtering

The parser automatically skips non-essential files:
- Lock files (`package-lock.json`, `yarn.lock`)
- Build outputs (`/dist/`, `/build/`, `/.next/`)
- Assets (`.svg`, `.png`, `.woff`)
- Config files (`.gitignore`, `.env`)

---

## 💬 Example Output

When the AI finds issues, you'll see inline comments like this on the exact lines:

```markdown
**⚠️ HIGH**: Missing Error Handling

The database connection doesn't have proper error handling. 
If the connection fails, the error won't be caught properly.

**Suggested Fix:**
```javascript
try {
  const conn = await mongoose.connect(process.env.MONGO_URI);
} catch (error) {
  console.error('Database connection failed:', error);
  throw error;
}
```
```

---

## ⚙️ AI Agent Settings

```yaml
Model: gemini-1.5-flash (or gemini-1.5-pro)
Temperature: 0.1  # Keep low for consistent reviews
System Message: "You are an expert code reviewer. Respond only with valid JSON."
User Message: {{ $json.aiPrompt }}
```

---

## 🔧 Customization

### Adjust Skip Patterns
Edit the `SKIP_PATTERNS` array in `step1_parse_and_prepare.js`:

```javascript
const SKIP_PATTERNS = [
  'package-lock.json',
  'yarn.lock',
  // Add your patterns...
];
```

### Tune Review Sensitivity
Modify these constants for your needs:

```javascript
const MIN_LINES = 5;           // Minimum lines to trigger review
const MAX_CHUNKS = 500;        // Max code sections to process
const CHUNKS_PER_AI_BATCH = 10; // Sections per AI request
```

### Add Team Best Practices (Optional)
Connect a Google Sheets node with your coding standards to prioritize team-specific rules.

---

## 🐛 Troubleshooting

| Issue | Solution |
|-------|----------|
| Comments not appearing | Verify line numbers match the new file version (not old) |
| 400 errors from Bitbucket | Check file path matches exactly as in the diff |
| AI returns invalid JSON | Lower temperature, ensure system prompt is clear |
| Rate limit errors | Increase wait time between comment posts |

---

## 🤝 Contributing

Contributions are welcome! Feel free to:
- Submit issues for bugs or feature requests
- Open PRs with improvements
- Share your customizations

---

<div align="center">

**Made with ❤️ using n8n + Google Gemini**

⭐ Star this repo if it helps your code review process!

</div>
