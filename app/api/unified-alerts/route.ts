import { NextRequest, NextResponse } from 'next/server'
import { BigQuery } from '@google-cloud/bigquery'
import { JapaneseNLPAnalyzer } from '@/lib/japanese-nlp-analyzer'
import { PatternMatcherV2 } from '@/lib/pattern-matcher-v2'
import { TextDecoder } from '@/lib/text-decoder'

const bigquery = new BigQuery()
const japaneseNLPAnalyzer = new JapaneseNLPAnalyzer()

// NLP分析結果のキャッシュ（メモリ内）
const nlpCache = new Map<string, any>()
const CACHE_TTL = 5 * 60 * 1000 // 5分間有効

export async function GET(request: NextRequest) {
  try {
    const startTime = performance.now()
    const { searchParams } = new URL(request.url)
    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '20')
    const search = searchParams.get('search') || ''
    const status = searchParams.get('status') || ''
    const level = searchParams.get('level') || ''
    const segment = searchParams.get('segment') || 'all'
    
    const offset = (page - 1) * limit

    console.log('🔍 統合アラートAPI開始:', { page, limit, search, status, level, segment })

    // 1. アラートデータ取得
    const dataFetchStart = performance.now()
    const alertsData = await fetchAlertsData(search, status, level, offset, limit)
    const dataFetchTime = performance.now() - dataFetchStart
    
    if (!alertsData.success) {
      return NextResponse.json({ success: false, error: alertsData.error }, { status: 500 })
    }

    // 2. NLP分析とパターンマッチング実行
    const nlpStart = performance.now()
    const enrichedAlerts = await enrichAlertsWithNLP(alertsData.alerts || [])
    const nlpTime = performance.now() - nlpStart
    
    // 3. セグメントフィルタリング
    const filterStart = performance.now()
    const filteredAlerts = filterAlertsBySegment(enrichedAlerts, segment)
    const filterTime = performance.now() - filterStart
    
    // 4. ページネーション情報の計算
    const totalCount = segment === 'all' ? alertsData.total : filteredAlerts.length
    const totalPages = Math.ceil(totalCount / limit)
    
    const totalTime = performance.now() - startTime
    
    console.log(`⏱️ パフォーマンス計測結果:
      - データ取得: ${dataFetchTime.toFixed(2)}ms
      - NLP分析: ${nlpTime.toFixed(2)}ms
      - フィルタリング: ${filterTime.toFixed(2)}ms
      - 総処理時間: ${totalTime.toFixed(2)}ms
      - 処理件数: ${alertsData.alerts?.length || 0}件`)
    
    // 5. 結果返却
    return NextResponse.json({
      success: true,
      alerts: filteredAlerts.slice(0, limit),
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1
      },
      segment_info: {
        selected: segment,
        available_segments: getAvailableSegments(),
        segment_counts: getSegmentCounts(enrichedAlerts)
      },
      analysis_summary: {
        total_analyzed: enrichedAlerts.length,
        patterns_detected: enrichedAlerts.filter(a => a.detected_pattern).length,
        high_risk_alerts: enrichedAlerts.filter(a => a.risk_score > 0.7).length
      },
      performance_metrics: {
        data_fetch_time: dataFetchTime,
        nlp_analysis_time: nlpTime,
        filtering_time: filterTime,
        total_time: totalTime,
        records_processed: alertsData.alerts?.length || 0
      }
    })

  } catch (error) {
    console.error('❌ 統合アラートAPIエラー:', error)
    return NextResponse.json({ 
      success: false, 
      error: 'Failed to fetch unified alerts',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 })
  }
}

/**
 * アラートデータを取得
 */
async function fetchAlertsData(search: string, status: string, level: string, offset: number, limit: number) {
  try {
    // 検索条件の構築
    let whereClause = '1=1'
    const params: any[] = []
    
    // 文字化けデータ、配信管理システム関連メール、各種自動メールアドレスを除外
    whereClause += ` AND (
      body NOT LIKE '$B%' AND
      body NOT LIKE '%$B%' AND
      body NOT LIKE '%以下のとおり配信依頼送信完了しました%' AND
      subject NOT LIKE '%配信管理システム配信完了報告%' AND
      \`from\` NOT LIKE '%info@%' AND
      \`from\` NOT LIKE '%noreply@%' AND
      \`from\` NOT LIKE '%support@%' AND
      \`from\` NOT LIKE '%magazine@%'
    )`
    
    if (search) {
      whereClause += ' AND (LOWER(subject) LIKE LOWER(?) OR LOWER(body) LIKE LOWER(?) OR LOWER(\`from\`) LIKE LOWER(?) OR CAST(alert_id AS STRING) = ?)'
      const searchTerm = `%${search}%`
      params.push(searchTerm, searchTerm, searchTerm, search)
    }
    
    if (status && status !== 'all') {
      whereClause += ' AND status = ?'
      params.push(status)
    }
    
    if (level && level !== 'all') {
      whereClause += ' AND priority = ?'
      params.push(level)
    }

    // 総件数取得
    const countQuery = `
      SELECT COUNT(DISTINCT thread_id) as total_count
      FROM \`viewpers.salesguard_alerts.alerts_clean_v7_dedup\`
      WHERE ${whereClause}
    `
    const [countResult] = await bigquery.query({ 
      query: countQuery, 
      params,
      useLegacySql: false 
    })
    const total = countResult[0]?.total_count || 0

    // アラートデータ取得
    const query = `
      WITH ThreadedAlerts AS (
        SELECT
          thread_id,
          MIN(date) as thread_start_time,
          MAX(date) as thread_last_activity,
          COUNT(*) as message_count,
          COALESCE(
            MAX(CASE WHEN is_root = true THEN alert_id END),
            MAX(alert_id)
          ) as alert_id,
          COALESCE(
            MAX(CASE WHEN is_root = true THEN message_id END),
            MIN(message_id)
          ) as root_message_id,
          COALESCE(
            MAX(CASE WHEN is_root = true THEN subject END),
            MAX(CASE WHEN subject IS NOT NULL AND subject != '' THEN subject END),
            '件名なし'
          ) as root_subject,
          COALESCE(
            MAX(CASE WHEN is_root = true THEN \`from\` END),
            MAX(CASE WHEN \`from\` IS NOT NULL AND \`from\` != '' THEN \`from\` END),
            '送信者不明'
          ) as root_from,
          COALESCE(
            MAX(CASE WHEN is_root = true THEN body END),
            MAX(CASE WHEN body IS NOT NULL AND body != '' THEN body END)
          ) as root_body,
          COALESCE(
            MAX(CASE WHEN \`to\` NOT LIKE '%@cross-m.co.jp%' THEN \`to\` END),
            'customer@example.com'
          ) as customer_email,
          MAX(priority) as priority,
          MAX(status) as status
        FROM \`viewpers.salesguard_alerts.alerts_clean_v7_dedup\`
        WHERE ${whereClause}
        GROUP BY thread_id
        HAVING thread_id IS NOT NULL
      ),
      ThreadMessages AS (
        SELECT 
          ta.*,
          ARRAY_AGG(
            STRUCT(
              a.message_id,
              COALESCE(a.subject, '件名なし') as message_subject,
              COALESCE(a.\`from\`, '送信者不明') as \`from\`,
              COALESCE(a.\`to\`, '宛先不明') as \`to\`,
              COALESCE(a.body, '本文なし') as body,
              a.date,
              a.reply_level,
              a.is_root
            )
          ) as messages
        FROM ThreadedAlerts ta
        JOIN \`viewpers.salesguard_alerts.alerts_clean_v7_dedup\` a
          ON ta.thread_id = a.thread_id
        WHERE ${whereClause}
        GROUP BY ta.thread_id, ta.thread_start_time, ta.thread_last_activity, ta.message_count, ta.alert_id, ta.root_message_id, ta.root_subject, ta.root_from, ta.root_body, ta.customer_email, ta.priority, ta.status
      )
      SELECT 
        tm.*,
        ROW_NUMBER() OVER (ORDER BY tm.thread_last_activity DESC) as row_num
      FROM ThreadMessages tm
      ORDER BY tm.thread_last_activity DESC
      LIMIT ${limit} OFFSET ${offset}
    `

    const [results] = await bigquery.query({ 
      query, 
      params,
      useLegacySql: false 
    })

    const alerts = (results || []).map((row: any) => ({
      id: row.alert_id || row.thread_id,
      thread_id: row.thread_id,
      subject: row.root_subject,
      sender: row.root_from,
      customer_email: row.customer_email,
      created_at: row.thread_start_time,
      updated_at: row.thread_last_activity,
      priority: row.priority || 'medium',
      status: row.status || 'pending',
      message_count: row.message_count,
      body: row.root_body,
      messages: row.messages || []
    }))

    return {
      success: true,
      alerts,
      total
    }

  } catch (error) {
    console.error('❌ アラートデータ取得エラー:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }
  }
}

/**
 * アラートデータにNLP分析とパターンマッチング結果を追加
 */
async function enrichAlertsWithNLP(alerts: any[]) {
  console.log(`🧠 ${alerts.length}件のアラートをNLP分析中...`)
  
  // 並列処理でNLP分析を実行（最大5件同時実行）
  const batchSize = 5
  const enrichedAlerts = []
  
  for (let i = 0; i < alerts.length; i += batchSize) {
    const batch = alerts.slice(i, i + batchSize)
    console.log(`📝 バッチ ${Math.floor(i / batchSize) + 1}/${Math.ceil(alerts.length / batchSize)} 処理中 (${i + 1}-${Math.min(i + batchSize, alerts.length)}件)`)
    
    // バッチ内で並列処理
    const batchPromises = batch.map(async (alert, batchIndex) => {
      try {
        const globalIndex = i + batchIndex
        console.log(`📝 ${globalIndex + 1}/${alerts.length}件目を分析中: ${alert.subject?.substring(0, 50)}...`)
        
        // テキスト前処理
        const preprocessedBody = TextDecoder.decodeText(alert.body || '').decodedText
        
        // キャッシュキーの生成
        const cacheKey = `${alert.id}_${preprocessedBody.length}_${preprocessedBody.substring(0, 100)}`
        
        // キャッシュから結果を取得
        let nlpResult
        const cachedResult = nlpCache.get(cacheKey)
        if (cachedResult && (Date.now() - cachedResult.timestamp) < CACHE_TTL) {
          console.log(`💾 キャッシュヒット: ${globalIndex + 1}件目`)
          nlpResult = cachedResult.result
        } else {
          // NLP分析実行
          console.log(`🧠 新規NLP分析: ${globalIndex + 1}件目`)
          nlpResult = await japaneseNLPAnalyzer.analyzeJapaneseText(preprocessedBody)
          
          // キャッシュに保存
          nlpCache.set(cacheKey, {
            result: nlpResult,
            timestamp: Date.now()
          })
        }
        
        // パターンマッチング実行
        const patternMatches = PatternMatcherV2.matchPatterns(
          alert.subject || '',
          preprocessedBody,
          {
            message_id: alert.id,
            thread_id: alert.thread_id,
            subject: alert.subject || '',
            body: preprocessedBody,
            sentiment: {
              score: nlpResult.nlpAnalysis.sentiment.score,
              magnitude: nlpResult.nlpAnalysis.sentiment.magnitude,
              label: nlpResult.nlpAnalysis.sentiment.score > 0 ? 'POSITIVE' : 
                     nlpResult.nlpAnalysis.sentiment.score < 0 ? 'NEGATIVE' : 'NEUTRAL'
            },
            entities: nlpResult.nlpAnalysis.entities,
            categories: nlpResult.nlpAnalysis.categories,
            syntax: {
              sentences: 1,
              tokens: preprocessedBody.length,
              avg_sentence_length: preprocessedBody.length
            },
            analysis_timestamp: new Date().toISOString()
          }
        )
        
        // 最適なパターンを選択
        const topPattern = patternMatches.length > 0 ? patternMatches[0] : null
        
        // 検知結果を統合
              const enrichedAlert = {
        ...alert,
        detected_pattern: topPattern?.pattern_name || null,
        detection_score: topPattern?.confidence || 0,
        risk_score: topPattern?.risk_score || 0,
        urgency_level: topPattern?.urgency_level || 'low',
        business_impact: topPattern?.business_impact || 'low',
        matched_keywords: topPattern?.matched_conditions || [],
        recommended_actions: topPattern?.recommended_actions || [],
        detection_details: topPattern?.detection_details || null,
        nlp_sentiment_score: nlpResult.nlpAnalysis.sentiment.score,
        nlp_sentiment_magnitude: nlpResult.nlpAnalysis.sentiment.magnitude,
        analysis_timestamp: new Date().toISOString()
      }
        
        return enrichedAlert
        
      } catch (error) {
        console.error(`❌ ${i + batchIndex + 1}件目の分析エラー:`, error)
        // エラーの場合は基本データのみ返す
        return {
          ...alerts[i + batchIndex],
          detected_pattern: null,
          detection_score: 0,
          risk_score: 0,
          urgency_level: 'low',
          business_impact: 'low',
          matched_keywords: [],
          recommended_actions: [],
          nlp_sentiment_score: 0,
          nlp_sentiment_magnitude: 0,
          analysis_timestamp: new Date().toISOString()
        }
      }
    })
    
    // バッチ内の並列処理を待機
    const batchResults = await Promise.all(batchPromises)
    enrichedAlerts.push(...batchResults)
    
    console.log(`✅ バッチ ${Math.floor(i / batchSize) + 1} 完了: ${batchResults.length}件`)
  }
  
  console.log(`✅ NLP分析完了: ${enrichedAlerts.length}件`)
  return enrichedAlerts
}

/**
 * セグメント別フィルタリング
 */
function filterAlertsBySegment(alerts: any[], segment: string) {
  if (segment === 'all') {
    return alerts
  }
  
  return alerts.filter(alert => alert.detected_pattern === segment)
}

/**
 * 利用可能なセグメント一覧
 */
function getAvailableSegments() {
  return [
    { id: 'all', name: '全てのアラート', description: '全てのアラートを表示' },
    { id: 'complaint_urgent', name: 'クレーム・苦情系', description: '緊急度の高いクレーム・苦情' },
    { id: 'complaint_general', name: '催促・未対応の不満', description: '催促や未対応への不満' },
    { id: 'anxiety_negative', name: '不安・消極的傾向', description: '不安感や消極的な表現' },
    { id: 'positive_engagement', name: '積極的関与', description: '積極的な関与や前向きな表現' },
    { id: 'tone_change_negative', name: 'トーン急変（ネガへ）', description: '会話のトーンが急激にネガティブに変化' },
    { id: 'cancellation_termination', name: 'キャンセル・取引終了系', description: 'キャンセルや取引終了の意思表示' },
    { id: 'upsell_opportunity', name: 'アップセルチャンス', description: 'アップセルや追加サービスの機会' },
    { id: 'cold_rejection', name: '冷たい拒絶・塩対応', description: '冷たい拒絶や塩対応' },
    { id: 'internal_crisis', name: '社内向け危機通報', description: '社内での危機的な状況の通報' },
    { id: 'unresponded_important_inquiry', name: '未返信重要問い合わせ', description: '顧客からの重要な問い合わせで未返信のもの' },
    { id: 'urgent_business_request', name: '緊急業務依頼', description: '緊急度の高い業務依頼や対応要求' }
  ]
}

/**
 * セグメント別件数取得
 */
function getSegmentCounts(alerts: any[]) {
  const segments = getAvailableSegments()
  const counts: { [key: string]: number } = {}
  
  // セグメントIDと日本語名のマッピング
  const segmentMapping: { [key: string]: string } = {
    'complaint_urgent': 'クレーム・苦情系',
    'complaint_general': '催促・未対応の不満',
    'anxiety_negative': '不安・消極的傾向',
    'positive_engagement': '積極的関与',
    'tone_change_negative': 'トーン急変（ネガへ）',
    'cancellation_termination': 'キャンセル・取引終了系',
    'upsell_opportunity': 'アップセルチャンス',
    'cold_rejection': '冷たい拒絶・塩対応',
    'internal_crisis': '社内向け危機通報',
    'unresponded_important_inquiry': '未返信重要問い合わせ',
    'urgent_business_request': '緊急業務依頼'
  }
  
  segments.forEach(segment => {
    if (segment.id === 'all') {
      counts[segment.id] = alerts.length
    } else {
      // 日本語名でマッチング
      const segmentName = segmentMapping[segment.id]
      if (segmentName) {
        counts[segment.id] = alerts.filter(alert => alert.detected_pattern === segmentName).length
      } else {
        counts[segment.id] = 0
      }
    }
  })
  
  console.log('🔍 セグメント件数計算結果:', counts)
  return counts
} 