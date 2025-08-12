import { NextRequest, NextResponse } from 'next/server'
import { BigQuery } from '@google-cloud/bigquery'

const bigquery = new BigQuery()

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '20')
    const search = searchParams.get('search') || ''
    const status = searchParams.get('status') || ''
    const level = searchParams.get('level') || ''
    
    const offset = (page - 1) * limit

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
    
    // スレッドごとにグループ化されたアラートを取得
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
          ) as customer_email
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
              a.is_root,
              a.source_file
            ) ORDER BY a.reply_level ASC, a.date ASC
          ) as messages
        FROM ThreadedAlerts ta
        LEFT JOIN \`viewpers.salesguard_alerts.alerts_clean_v7_dedup\` a ON ta.thread_id = a.thread_id
        GROUP BY ta.thread_id, ta.thread_start_time, ta.thread_last_activity, ta.message_count, 
                 ta.alert_id, ta.root_message_id, ta.root_subject, ta.root_from, ta.root_body, ta.customer_email
      )
      SELECT 
        thread_id,
        CONCAT('ALT-', CAST(alert_id AS STRING)) as id,
        COALESCE(root_subject, '件名なし') as subject,
        root_from as sender,
        'キーワード未設定' as keyword,
        '中' as priority,
        '新規' as status,
        50 as score,
        '営業部' as department,
        customer_email,
        thread_start_time as created_at,
        thread_last_activity as updated_at,
        message_count,
        COALESCE(root_body, '本文なし') as body,
        messages
      FROM ThreadMessages tm
      ORDER BY thread_last_activity DESC
      LIMIT ${limit} OFFSET ${offset}
    `

    // 総件数を取得
    const countQuery = `
      SELECT COUNT(DISTINCT thread_id) as total
      FROM \`viewpers.salesguard_alerts.alerts_clean_v7_dedup\`
      WHERE ${whereClause} AND thread_id IS NOT NULL
    `

    const [results, countResults] = await Promise.all([
      bigquery.query({
        query,
        params,
        useLegacySql: false,
        maximumBytesBilled: '1000000000'
      }),
      bigquery.query({
        query: countQuery,
        params,
        useLegacySql: false,
        maximumBytesBilled: '1000000000'
      })
    ])

    const alerts = results[0] || []
    const total = countResults[0]?.[0]?.total || 0
    const totalPages = Math.ceil(total / limit)

    // レスポンスヘッダーにキャッシュ設定を追加
    const headers = {
      'Cache-Control': 'public, max-age=300, s-maxage=300',
      'CDN-Cache-Control': 'public, max-age=300',
      'Vercel-CDN-Cache-Control': 'public, max-age=300'
    }

    return NextResponse.json({
      success: true,
      alerts,
      pagination: {
        page,
        limit,
        offset,
        total,
        totalPages,
        hasNext: page < totalPages,
        hasPrev: page > 1
      },
      searchInfo: search ? { searchTerm: search, resultsCount: alerts.length, totalResults: total } : null
    }, { headers })

  } catch (error) {
    console.error('Threaded alerts API error:', error)
    return NextResponse.json(
      { 
        success: false, 
        error: 'Failed to fetch threaded alerts',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    )
  }
} 