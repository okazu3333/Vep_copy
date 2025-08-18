import { LanguageServiceClient, protos } from '@google-cloud/language'
import { BigQuery } from '@google-cloud/bigquery'

// NLP分析結果の型定義
export interface NLPAnalysisResult {
  message_id: string
  thread_id: string
  subject: string
  body: string
  sentiment: {
    score: number
    magnitude: number
    label: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL'
  }
  entities: Array<{
    name: string
    type: string
    salience: number
    metadata?: Record<string, string>
  }>
  categories: Array<{
    name: string
    confidence: number
  }>
  syntax: {
    sentences: number
    tokens: number
    avg_sentence_length: number
  }
  analysis_timestamp: string
}

// バッチ分析結果の型定義
export interface BatchNLPAnalysisResult {
  total_processed: number
  successful_analyses: number
  failed_analyses: number
  results: NLPAnalysisResult[]
  summary: {
    sentiment_distribution: Record<string, number>
    top_entities: Array<{ name: string; count: number }>
    top_categories: Array<{ name: string; count: number }>
    avg_sentiment_score: number
    avg_magnitude: number
  }
  processing_time_ms: number
}

// 検知パターンマッチング結果の型定義
export interface PatternMatchResult {
  pattern_id: string
  pattern_name: string
  confidence: number
  matched_conditions: string[]
  risk_score: number
  urgency_level: 'critical' | 'high' | 'medium' | 'low'
  business_impact: 'high' | 'medium' | 'low'
  recommended_actions: string[]
}

export class NLPAnalyzerV2 {
  private languageClient: LanguageServiceClient
  private bigquery: BigQuery

  constructor() {
    this.languageClient = new LanguageServiceClient()
    this.bigquery = new BigQuery()
  }

  // 単一テキストのNLP分析
  async analyzeText(text: string): Promise<any> {
    try {
      const document = {
        content: text,
        type: 'PLAIN_TEXT' as const,
        language: 'ja'
      }

      // 感情分析
      const [sentimentResult] = await this.languageClient.analyzeSentiment({ document })
      const sentiment = sentimentResult.documentSentiment

      // エンティティ分析
      const [entityResult] = await this.languageClient.analyzeEntities({ document })
      const entities = entityResult.entities || []

      // カテゴリ分析
      const [categoryResult] = await this.languageClient.classifyText({ document })
      const categories = categoryResult.categories || []

      // 構文分析
      const [syntaxResult] = await this.languageClient.analyzeSyntax({ document })
      const tokens = syntaxResult.tokens || []
      const sentences = syntaxResult.sentences || []

      return {
        sentiment: {
          score: sentiment?.score || 0,
          magnitude: sentiment?.magnitude || 0,
          label: this.getSentimentLabel(sentiment?.score || 0)
        },
        entities: entities.map(entity => ({
          name: entity.name || '',
          type: entity.type || '',
          salience: entity.salience || 0,
          metadata: entity.metadata || {}
        })),
        categories: categories.map(category => ({
          name: category.name || '',
          confidence: category.confidence || 0
        })),
        syntax: {
          sentences: sentences.length,
          tokens: tokens.length,
          avg_sentence_length: sentences.length > 0 ? tokens.length / sentences.length : 0
        }
      }
    } catch (error) {
      console.error('NLP分析エラー:', error)
      throw error
    }
  }

  // 感情ラベルの取得
  private getSentimentLabel(score: number): 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' {
    if (score > 0.1) return 'POSITIVE'
    if (score < -0.1) return 'NEGATIVE'
    return 'NEUTRAL'
  }

  // BigQueryからメールデータを取得してNLP分析
  async analyzeEmailsFromBigQuery(limit: number = 100): Promise<BatchNLPAnalysisResult> {
    const startTime = Date.now()
    
    try {
      // BigQueryからメールデータを取得
      const query = `
        SELECT 
          message_id,
          thread_id,
          subject,
          body,
          date
        FROM \`viewpers.salesguard_alerts.email_messages\`
        WHERE body IS NOT NULL AND LENGTH(TRIM(body)) > 10
        ORDER BY date DESC
        LIMIT ${limit}
      `

      const [rows] = await this.bigquery.query({ query })
      console.log(`📧 ${rows.length}件のメールデータを取得しました`)

      const results: NLPAnalysisResult[] = []
      let successful = 0
      let failed = 0

      // 各メールに対してNLP分析を実行
      for (const row of rows) {
        try {
          const nlpResult = await this.analyzeText(row.body)
          
          const result: NLPAnalysisResult = {
            message_id: row.message_id,
            thread_id: row.thread_id,
            subject: row.subject || '',
            body: row.body,
            ...nlpResult,
            analysis_timestamp: new Date().toISOString()
          }

          results.push(result)
          successful++
        } catch (error) {
          console.error(`メール分析エラー (${row.message_id}):`, error)
          failed++
        }
      }

      // 結果のサマリーを計算
      const summary = this.calculateSummary(results)

      return {
        total_processed: rows.length,
        successful_analyses: successful,
        failed_analyses: failed,
        results,
        summary,
        processing_time_ms: Date.now() - startTime
      }

    } catch (error) {
      console.error('BigQueryからのメール分析エラー:', error)
      throw error
    }
  }

  // 分析結果のサマリー計算
  private calculateSummary(results: NLPAnalysisResult[]) {
    if (results.length === 0) {
      return {
        sentiment_distribution: {},
        top_entities: [],
        top_categories: [],
        avg_sentiment_score: 0,
        avg_magnitude: 0
      }
    }

    // 感情分布
    const sentimentCounts: Record<string, number> = {}
    let totalSentimentScore = 0
    let totalMagnitude = 0

    // エンティティ集計
    const entityCounts: Record<string, number> = {}
    const categoryCounts: Record<string, number> = {}

    results.forEach(result => {
      // 感情集計
      const label = result.sentiment.label
      sentimentCounts[label] = (sentimentCounts[label] || 0) + 1
      totalSentimentScore += result.sentiment.score
      totalMagnitude += result.sentiment.magnitude

      // エンティティ集計
      result.entities.forEach(entity => {
        entityCounts[entity.name] = (entityCounts[entity.name] || 0) + 1
      })

      // カテゴリ集計
      result.categories.forEach(category => {
        categoryCounts[category.name] = (categoryCounts[category.name] || 0) + 1
      })
    })

    // トップエンティティとカテゴリを取得
    const topEntities = Object.entries(entityCounts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([name, count]) => ({ name, count }))

    const topCategories = Object.entries(categoryCounts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([name, count]) => ({ name, count }))

    return {
      sentiment_distribution: sentimentCounts,
      top_entities: topEntities,
      top_categories: topCategories,
      avg_sentiment_score: totalSentimentScore / results.length,
      avg_magnitude: totalMagnitude / results.length
    }
  }

  // 特定のスレッドの分析
  async analyzeThread(threadId: string): Promise<NLPAnalysisResult[]> {
    try {
      const query = `
        SELECT 
          message_id,
          thread_id,
          subject,
          body,
          date
        FROM \`viewpers.salesguard_alerts.email_messages\`
        WHERE thread_id = @threadId
        ORDER BY date ASC
      `

      const [rows] = await this.bigquery.query({
        query,
        params: { threadId: threadId }
      })

      const results: NLPAnalysisResult[] = []

      for (const row of rows) {
        try {
          const nlpResult = await this.analyzeText(row.body)
          
          const result: NLPAnalysisResult = {
            message_id: row.message_id,
            thread_id: row.thread_id,
            subject: row.subject || '',
            body: row.body,
            ...nlpResult,
            analysis_timestamp: new Date().toISOString()
          }

          results.push(result)
        } catch (error) {
          console.error(`スレッド分析エラー (${row.message_id}):`, error)
        }
      }

      return results

    } catch (error) {
      console.error('スレッド分析エラー:', error)
      throw error
    }
  }

  // 分析結果をBigQueryに保存
  async saveAnalysisResults(results: NLPAnalysisResult[]): Promise<void> {
    try {
      const dataset = this.bigquery.dataset('salesguard_alerts')
      const table = dataset.table('nlp_analysis_results')

      // テーブルが存在しない場合は作成
      const [exists] = await table.exists()
      if (!exists) {
        const schema = [
          { name: 'message_id', type: 'STRING' },
          { name: 'thread_id', type: 'STRING' },
          { name: 'subject', type: 'STRING' },
          { name: 'body', type: 'STRING' },
          { name: 'sentiment_score', type: 'FLOAT64' },
          { name: 'sentiment_magnitude', type: 'FLOAT64' },
          { name: 'sentiment_label', type: 'STRING' },
          { name: 'entities', type: 'STRING' },
          { name: 'categories', type: 'STRING' },
          { name: 'syntax_sentences', type: 'INT64' },
          { name: 'syntax_tokens', type: 'INT64' },
          { name: 'avg_sentence_length', type: 'FLOAT64' },
          { name: 'analysis_timestamp', type: 'TIMESTAMP' }
        ]

        await table.create({ schema })
        console.log('NLP分析結果テーブルを作成しました')
      }

      // データを挿入
      const rows = results.map(result => ({
        message_id: result.message_id,
        thread_id: result.thread_id,
        subject: result.subject,
        body: result.body,
        sentiment_score: result.sentiment.score,
        sentiment_magnitude: result.sentiment.magnitude,
        sentiment_label: result.sentiment.label,
        entities: JSON.stringify(result.entities),
        categories: JSON.stringify(result.categories),
        syntax_sentences: result.syntax.sentences,
        syntax_tokens: result.syntax.tokens,
        avg_sentence_length: result.syntax.avg_sentence_length,
        analysis_timestamp: result.analysis_timestamp
      }))

      await table.insert(rows)
      console.log(`${rows.length}件のNLP分析結果を保存しました`)

    } catch (error) {
      console.error('NLP分析結果の保存エラー:', error)
      throw error
    }
  }
} 