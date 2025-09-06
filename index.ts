import { config } from 'dotenv'
import { z } from 'zod'

// Load environment variables
config({quiet: true})

const PURCHASED_TAG = '746921'
const PURCHASED_EPIC_AI_TAG = '10321572'
const PURCHASED_WORKSHOP_TAG = '1098500'
const PURCHASED_MCP_FUNDAMENTALS_TAG = '10321585'
const PURCHASED_MCP_ADVANCED_TAG = '10321588'

const fundamentalsProperties = [
	'purchased_mcp_workshop',
	'purchased_workshop_mcp_fundamentals_2025_07_28_jiiyu_on',
	'purchased_workshop_mcp_fundamentals_2025_06_25_bqi89_on',
	'purchased_event_series_workshop_mcp_fundamentals_2025_07_16_yg4d2_on',
]

const advancedProperties = [
	'purchased_workshop_advanced_mcp_features_2025_07_30_yfztp_on',
	'purchased_event_series_advanced_mcp_features_2025_07_18_j5318_on',
]

// Zod schemas for validation
const SubscriberSchema = z.object({
	id: z.number(),
	first_name: z.string().nullable(),
	email_address: z.string().email(),
	state: z.enum(['active', 'cancelled', 'bounced', 'complained', 'inactive']),
	created_at: z.string(),
	fields: z.record(z.any()),
	tags: z.array(z.object({
		id: z.number(),
		name: z.string()
	})).optional()
})

const SubscribersResponseSchema = z.object({
	subscribers: z.array(SubscriberSchema),
	pagination: z.object({
		has_previous_page: z.boolean(),
		has_next_page: z.boolean(),
		start_cursor: z.string(),
		end_cursor: z.string(),
		per_page: z.number()
	})
})

const TagResponseSchema = z.object({
	subscriber: SubscriberSchema
})

// TypeScript types derived from Zod schemas
type Subscriber = z.infer<typeof SubscriberSchema>
type SubscribersResponse = z.infer<typeof SubscribersResponseSchema>
type TagResponse = z.infer<typeof TagResponseSchema>

// Rate limiting configuration
const RATE_LIMIT_CONFIG = {
	maxRetries: 5,
	baseDelay: 1000, // 1 second
	maxDelay: 30000, // 30 seconds
}

// Individual tagging configuration
const TAGGING_CONFIG = {
	batchSize: 50, // Process subscribers in batches for better progress tracking
}

// Progress tracking utilities
function createProgressBar(current: number, total: number, width: number = 40): string {
	const percentage = total > 0 ? (current / total) : 0
	const filledWidth = Math.round(width * percentage)
	const emptyWidth = width - filledWidth
	
	const filled = '█'.repeat(filledWidth)
	const empty = '░'.repeat(emptyWidth)
	
	return `[${filled}${empty}] ${Math.round(percentage * 100)}% (${current}/${total})`
}

function formatTime(seconds: number): string {
	if (seconds < 60) return `${Math.round(seconds)}s`
	const minutes = Math.floor(seconds / 60)
	const remainingSeconds = Math.round(seconds % 60)
	return `${minutes}m ${remainingSeconds}s`
}

class KitApiClient {
	#apiKey: string
	#baseUrl = 'https://api.kit.com/v4'
	#requestCount = 0
	#lastRequestTime = 0

	constructor(apiKey: string) {
		this.#apiKey = apiKey
	}

	// Rate limiting: max 120 requests per 60 seconds for API keys
	async #enforceRateLimit() {
		const now = Date.now()
		const timeSinceLastRequest = now - this.#lastRequestTime
		
		// Ensure minimum 500ms between requests (120 requests / 60 seconds = 0.5 seconds per request)
		const minInterval = 500
		if (timeSinceLastRequest < minInterval) {
			const delay = minInterval - timeSinceLastRequest
			await new Promise(resolve => setTimeout(resolve, delay))
		}
		
		this.#lastRequestTime = Date.now()
		this.#requestCount++
	}

	async #makeRequestWithRetry<T>(endpoint: string, options: RequestInit = {}, schema: z.ZodSchema<T>): Promise<T> {
		let lastError: Error | null = null
		
		for (let attempt = 0; attempt <= RATE_LIMIT_CONFIG.maxRetries; attempt++) {
			try {
				await this.#enforceRateLimit()
				return await this.#makeRequest(endpoint, options, schema)
			} catch (error) {
				lastError = error instanceof Error ? error : new Error(String(error))
				
				// Check if it's a 429 rate limit error
				if (lastError.message.includes('429')) {
					if (attempt < RATE_LIMIT_CONFIG.maxRetries) {
						// Exponential backoff with jitter
						const delay = Math.min(
							RATE_LIMIT_CONFIG.baseDelay * Math.pow(2, attempt) + Math.random() * 1000,
							RATE_LIMIT_CONFIG.maxDelay
						)
						
						console.log(`   ⏳ Rate limited (attempt ${attempt + 1}/${RATE_LIMIT_CONFIG.maxRetries + 1}). Waiting ${Math.round(delay)}ms...`)
						await new Promise(resolve => setTimeout(resolve, delay))
						continue
					}
				}
				
				// For non-429 errors or max retries reached, throw immediately
				throw lastError
			}
		}
		
		throw lastError
	}

	async #makeRequest<T>(endpoint: string, options: RequestInit = {}, schema: z.ZodSchema<T>): Promise<T> {
		const url = `${this.#baseUrl}${endpoint}`
		const headers = {
			'X-Kit-Api-Key': this.#apiKey,
			'Content-Type': 'application/json',
			...options.headers,
		}

		const response = await fetch(url, {
			...options,
			headers,
		})

		if (!response.ok) {
			const errorText = await response.text()
			throw new Error(`API request failed: ${response.status} ${response.statusText} - ${errorText}`)
		}

		const rawData = await response.json()
		
		try {
			return schema.parse(rawData)
		} catch (error) {
			if (error instanceof z.ZodError) {
				console.error('❌ Validation error:', error.errors)
				throw new Error(`API response validation failed: ${error.message}`)
			}
			throw error
		}
	}

	async getSubscribers(): Promise<Subscriber[]> {
		console.log('📋 Fetching all subscribers...')
		const allSubscribers: Subscriber[] = []
		let afterCursor: string | undefined
		let pageCount = 0

		do {
			pageCount++
			console.log(`📄 Fetching page ${pageCount}...`)
			
			const params = new URLSearchParams()
			params.append('per_page', '500') // Use max per page to minimize requests
			if (afterCursor) params.append('after', afterCursor)
			
			const endpoint = `/subscribers?${params.toString()}`
			const response = await this.#makeRequestWithRetry<SubscribersResponse>(endpoint, {}, SubscribersResponseSchema)
			
			allSubscribers.push(...response.subscribers)
			console.log(`   ✅ Page ${pageCount}: ${response.subscribers.length} subscribers`)
			
			afterCursor = response.pagination.has_next_page ? response.pagination.end_cursor : undefined
		} while (afterCursor)

		console.log(`✅ Found ${allSubscribers.length} total subscribers across ${pageCount} pages`)
		return allSubscribers
	}

	async tagSubscriber(subscriberId: number, tagId: string): Promise<TagResponse> {
		const response = await this.#makeRequestWithRetry<TagResponse>(`/tags/${tagId}/subscribers/${subscriberId}`, {
			method: 'POST',
		}, TagResponseSchema)
		return response
	}
}

function hasNonBlankProperty(subscriber: Subscriber, properties: string[]): boolean {
	return properties.some(prop => {
		const value = subscriber.fields[prop]
		return value && value !== '' && value !== null && value !== undefined
	})
}

function determineTags(subscriber: Subscriber): string[] {
	const tags: string[] = []

	// Check for MCP Fundamentals properties
	if (hasNonBlankProperty(subscriber, fundamentalsProperties)) {
		tags.push(PURCHASED_MCP_FUNDAMENTALS_TAG)
	}
	
	// Check for MCP Advanced properties
	if (hasNonBlankProperty(subscriber, advancedProperties)) {
		tags.push(PURCHASED_MCP_ADVANCED_TAG)
	}
	
	if (tags.length > 0) {
		tags.push(PURCHASED_WORKSHOP_TAG)
		tags.push(PURCHASED_EPIC_AI_TAG)
		tags.push(PURCHASED_TAG)
	}

	return tags
}

function getExistingTagIds(subscriber: Subscriber): number[] {
	return subscriber.tags?.map(tag => tag.id) || []
}

function filterNewTags(subscriber: Subscriber, tagsToApply: string[]): string[] {
	const existingTagIds = getExistingTagIds(subscriber)
	return tagsToApply.filter(tagId => !existingTagIds.includes(parseInt(tagId)))
}

async function processSubscribers(dryRun: boolean = false) {
	const apiKey = process.env.KIT_V4_API_KEY
	if (!apiKey) {
		throw new Error('KIT_V4_API_KEY environment variable is required')
	}

	const client = new KitApiClient(apiKey)
	
	console.log(`🚀 Starting subscriber processing... ${dryRun ? '(DRY RUN)' : ''}`)
	console.log('='.repeat(50))

	try {
		// Get all subscribers with pagination
		const subscribers = await client.getSubscribers()
		
		// Filter to only active subscribers
		const activeSubscribers = subscribers.filter(sub => sub.state === 'active')
		console.log(`📊 Processing ${activeSubscribers.length} active subscribers`)

		// Find subscribers that need tags
		const subscribersToProcess: Array<{ subscriber: Subscriber; tags: string[] }> = []
		
		for (const subscriber of activeSubscribers) {
			const tagsToApply = determineTags(subscriber)
			if (tagsToApply.length > 0) {
				const newTags = filterNewTags(subscriber, tagsToApply)
				if (newTags.length > 0) {
					subscribersToProcess.push({ subscriber, tags: newTags })
				}
			}
		}

		if (subscribersToProcess.length === 0) {
			console.log('✅ No tags to apply - all subscribers already have required tags')
			return
		}

		console.log(`🏷️  Found ${subscribersToProcess.length} subscribers needing tags`)

		// Log what would be applied
		console.log('\n📋 Tags to be applied:')
		for (const { subscriber, tags } of subscribersToProcess) {
			console.log(`   👤 ${subscriber.email_address}: ${tags.join(', ')}`)
		}

		if (dryRun) {
			const totalTags = subscribersToProcess.reduce((sum, { tags }) => sum + tags.length, 0)
			console.log(`\n🔍 DRY RUN: Would apply ${totalTags} tags to ${subscribersToProcess.length} subscribers`)
			return
		}

		// Process subscribers in batches for better progress tracking
		const batches = []
		for (let i = 0; i < subscribersToProcess.length; i += TAGGING_CONFIG.batchSize) {
			batches.push(subscribersToProcess.slice(i, i + TAGGING_CONFIG.batchSize))
		}

		console.log(`\n📦 Processing ${batches.length} batch(es) of up to ${TAGGING_CONFIG.batchSize} subscribers each...`)

		let totalSuccess = 0
		let totalFailures = 0
		let batchCount = 0
		const startTime = Date.now()

		for (const batch of batches) {
			batchCount++
			console.log(`\n📦 Processing batch ${batchCount}/${batches.length} (${batch.length} subscribers)...`)
			
			for (let i = 0; i < batch.length; i++) {
				const { subscriber, tags } = batch[i]
				const subscriberProgress = createProgressBar(i + 1, batch.length, 30)
				console.log(`\n👤 ${subscriberProgress} Processing: ${subscriber.email_address}`)
				console.log(`   🏷️  Tags to apply: ${tags.join(', ')}`)

				for (let j = 0; j < tags.length; j++) {
					const tagId = tags[j]
					const tagProgress = createProgressBar(j + 1, tags.length, 20)
					process.stdout.write(`   🏷️  ${tagProgress} Tagging with ${tagId}... `)
					
					try {
						await client.tagSubscriber(subscriber.id, tagId)
						process.stdout.write('✅\n')
						totalSuccess++
					} catch (error) {
						const errorMessage = error instanceof Error ? error.message : 'Unknown error'
						process.stdout.write('❌\n')
						console.error(`      ❌ Failed: ${errorMessage}`)
						totalFailures++
					}
				}

				// Calculate and display estimated time remaining
				const currentTime = Date.now()
				const elapsedTime = (currentTime - startTime) / 1000
				const completedSubscribers = (batchCount - 1) * TAGGING_CONFIG.batchSize + i + 1
				const totalSubscribers = subscribersToProcess.length
				const remainingSubscribers = totalSubscribers - completedSubscribers
				
				if (remainingSubscribers > 0 && completedSubscribers > 0) {
					const avgTimePerSubscriber = elapsedTime / completedSubscribers
					const estimatedTimeRemaining = avgTimePerSubscriber * remainingSubscribers
					
					console.log(`   ⏱️  Completed ${completedSubscribers}/${totalSubscribers} subscribers`)
					console.log(`   🕐 Estimated time remaining: ${formatTime(estimatedTimeRemaining)}`)
				}
			}
		}

		const endTime = Date.now()
		const totalTime = (endTime - startTime) / 1000

		// Summary
		console.log('\n' + '='.repeat(50))
		console.log('📊 PROCESSING SUMMARY')
		console.log('='.repeat(50))
		console.log(`Total subscribers processed: ${activeSubscribers.length}`)
		console.log(`Subscribers needing tags: ${subscribersToProcess.length}`)
		console.log(`Successful taggings: ${totalSuccess}`)
		console.log(`Failed taggings: ${totalFailures}`)
		console.log(`Batches processed: ${batchCount}`)
		console.log(`Total time: ${formatTime(totalTime)}`)
		console.log(`Average time per tagging: ${totalTime > 0 ? formatTime(totalTime / (totalSuccess + totalFailures)) : 'N/A'}`)

	} catch (error) {
		console.error('💥 Fatal error:', error)
		throw error
	}
}

// Main execution
async function main() {
	const dryRun = process.argv.includes('--dry-run')
	
	try {
		await processSubscribers(dryRun)
		console.log('\n✅ Processing completed successfully!')
	} catch (error) {
		console.error('\n💥 Processing failed:', error)
		process.exit(1)
	}
}

// Run the script if this file is executed directly
if (require.main === module) {
	main()
}

export { processSubscribers, KitApiClient, determineTags }
