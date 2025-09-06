# Kit Subscriber Tagger

A TypeScript script that finds subscribers with non-blank properties and applies appropriate tags using the Kit (ConvertKit) API.

## Features

- 🔍 Finds subscribers with non-blank properties
- 🏷️ Applies appropriate tags based on property values
- 📊 Comprehensive logging and progress tracking
- 🔒 Dry run mode for safe testing
- ⚡ Handles errors gracefully with detailed reporting

## Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create a `.env` file:**
   ```bash
   KIT_V4_API_KEY=your_api_key_here
   ```

3. **Install TypeScript and tsx globally (if not already installed):**
   ```bash
   npm install -g typescript tsx
   ```

## Usage

### Dry Run (Recommended first)
Test the script without making any changes:
```bash
npm run dry-run
# or
tsx index.ts --dry-run
```

### Live Run
Apply tags to subscribers:
```bash
npm start
# or
tsx index.ts
```

## Tag Logic

The script applies tags based on the following logic:

- **Purchased Tag (746921)**: Applied to any subscriber with non-blank values in fundamentals or advanced properties
- **Epic AI Tag (10321572)**: Applied to subscribers with `purchased_epic_ai` property
- **MCP Fundamentals Tag (10321585)**: Applied to subscribers with any fundamentals property
- **MCP Advanced Tag (10321588)**: Applied to subscribers with any advanced properties

## Properties Monitored

### Fundamentals Properties:
- `purchased_mcp_workshop`
- `purchased_workshop_mcp_fundamentals_2025_07_28_jiiyu_on`
- `purchased_workshop_mcp_fundamentals_2025_06_25_bqi89_on`
- `purchased_event_series_workshop_mcp_fundamentals_2025_07_16_yg4d2_on`

### Advanced Properties:
- `purchased_workshop_advanced_mcp_features_2025_07_30_yfztp_on`
- `purchased_event_series_advanced_mcp_features_2025_07_18_j5318_on`

## Output

The script provides detailed logging including:
- Progress through subscribers
- Tags being applied
- Error handling
- Summary statistics

## Error Handling

- API errors are logged with details
- Failed tag applications are tracked
- The script continues processing other subscribers even if some fail
- A summary of all errors is provided at the end

## Safety Features

- Only processes active subscribers
- Dry run mode for testing
- Comprehensive error logging
- No duplicate tag applications (handled by API)
