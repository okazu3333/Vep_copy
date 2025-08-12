import { NextRequest, NextResponse } from 'next/server'
import { BigQuery } from '@google-cloud/bigquery'

const bigquery = new BigQuery()

export async function GET(request: NextRequest) {
  try {
    // 現在のテーブル構造を確認
    const checkQuery = `
      SELECT 
        message_id,
        thread_id,
        alert_id,
        subject,
        \`from\`,
        \`to\`,
        date
      FROM \`viewpers.salesguard_alerts.email_messages\`
      LIMIT 1
    `

    const results = await bigquery.query({
      query: checkQuery,
      useLegacySql: false
    })

    // 存在するフィールドと不足フィールドを分析
    const sampleData = results[0]?.[0] || {}
    const existingFields = Object.keys(sampleData).filter(key => sampleData[key] !== undefined)
    const missingFields = []

    const requiredFields = [
      'detected_keyword', 'priority', 'status', 'score', 'department', 'customer_email'
    ]

    for (const field of requiredFields) {
      if (!existingFields.includes(field)) {
        missingFields.push(field)
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        existingFields,
        missingFields,
        sampleData,
        message: 'テーブル構造の分析が完了しました'
      }
    })

  } catch (error) {
    console.error('Check table structure API error:', error)
    return NextResponse.json(
      { 
        success: false, 
        error: 'Failed to check table structure',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    )
  }
} 