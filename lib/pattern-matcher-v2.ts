import { NLPAnalysisResult, PatternMatchResult } from './nlp-analyzer-v2'

// 検知パターンの型定義
export interface DetectionPattern {
  id: string
  name: string
  description: string
  category: 'critical' | 'high' | 'medium' | 'low' | 'opportunity'
  keywords: string[]
  nlpConditions: {
    sentiment?: {
      min?: number
      max?: number
      required?: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL'
    }
    magnitude?: {
      min?: number
      max?: number
    }
    entities?: {
      required?: string[]
      excluded?: string[]
    }
    categories?: {
      required?: string[]
      excluded?: string[]
    }
    textLength?: {
      min?: number
      max?: number
    }
    urgency?: {
      indicators: string[]
      required?: number
    }
  }
  riskScore: number
  urgencyLevel: 'critical' | 'high' | 'medium' | 'low'
  businessImpact: 'high' | 'medium' | 'low'
  recommendedActions: string[]
  examples: string[]
  useCase: string
}

// 検知パターンの定義
export const DETECTION_PATTERNS: DetectionPattern[] = [
  {
    id: 'complaint_urgent',
    name: 'クレーム・苦情系',
    description: '顧客からの強い不満や苦情の検出',
    category: 'critical',
    keywords: ['クレーム', '不具合', 'トラブル', 'おかしい', '問題', '故障', 'エラー', '動かない', '困っている', '対応して', '改善して', '修正して'],
    nlpConditions: {
      sentiment: { max: -0.3, required: 'NEGATIVE' },
      magnitude: { min: 1.2 },
      urgency: { indicators: ['緊急', '至急', '早急', 'すぐに', '今すぐ'], required: 1 }
    },
    riskScore: 95,
    urgencyLevel: 'critical',
    businessImpact: 'high',
    recommendedActions: [
      '即座に担当者に連絡',
      '1時間以内に顧客と直接通話',
      '問題の詳細調査',
      '顧客への謝罪',
      '解決策の即座提案',
      '上長への緊急報告'
    ],
    examples: [
      '「●●が動かないのですが。早急に対応願います」',
      '「システムに重大な問題があります」',
      '「サービスが使えなくて困っています」'
    ],
    useCase: '顧客からの強い不満や苦情の検出'
  },
  {
    id: 'follow_up_dissatisfaction',
    name: '催促・未対応の不満',
    description: '対応の遅れや催促への不満の検出',
    category: 'high',
    keywords: ['まだですか', 'いつまで', '対応して', '返事がない', '待っています', '遅い', '早く', '急いで', '催促', '連絡がない', '返信待ち'],
    nlpConditions: {
      sentiment: { max: -0.2, required: 'NEGATIVE' },
      magnitude: { min: 1.0 },
      urgency: { indicators: ['待っています', '催促', '早く'], required: 1 }
    },
    riskScore: 80,
    urgencyLevel: 'high',
    businessImpact: 'medium',
    recommendedActions: [
      '即座に顧客に連絡',
      '対応状況の説明',
      '具体的な対応スケジュール提示',
      '担当者の明確化',
      '定期的な進捗報告'
    ],
    examples: [
      '「まだ対応いただけていないでしょうか」',
      '「いつまでお待ちすればよいでしょうか」',
      '「返事を待っています」'
    ],
    useCase: '対応の遅れや催促への不満の検出'
  },
  {
    id: 'anxiety_passive_tendency',
    name: '不安・消極的傾向',
    description: '顧客の不安感や消極的な態度の検出',
    category: 'medium',
    keywords: ['不安', '心配', '大丈夫でしょうか', '問題ないでしょうか', '確認したい', '検討中', '考え中', '迷っています', '慎重に'],
    nlpConditions: {
      sentiment: { max: 0.1 },
      magnitude: { min: 0.8 },
      entities: { required: ['不安', '心配', '確認'] }
    },
    riskScore: 60,
    urgencyLevel: 'medium',
    businessImpact: 'medium',
    recommendedActions: [
      '不安点の詳細ヒアリング',
      '具体的な説明資料の提供',
      '成功事例の紹介',
      '段階的な導入提案',
      '定期的なフォローアップ'
    ],
    examples: [
      '「本当に大丈夫でしょうか」',
      '「不安な点があります」',
      '「慎重に検討したいと思います」'
    ],
    useCase: '顧客の不安感や消極的な態度の検出'
  },
  {
    id: 'positive_engagement',
    name: '積極的関与',
    description: '顧客の積極的な関与や興味の検出',
    category: 'opportunity',
    keywords: ['興味があります', '詳しく教えて', '導入したい', '検討したい', '進めたい', '良いですね', '素晴らしい', '期待しています'],
    nlpConditions: {
      sentiment: { min: 0.3, required: 'POSITIVE' },
      magnitude: { min: 1.0 },
      entities: { required: ['興味', '導入', '検討'] }
    },
    riskScore: 20,
    urgencyLevel: 'low',
    businessImpact: 'high',
    recommendedActions: [
      '詳細資料の提供',
      'デモンストレーションの提案',
      '導入スケジュールの検討',
      '担当者の紹介',
      '次のステップの提案'
    ],
    examples: [
      '「とても興味があります」',
      '「詳しく教えてください」',
      '「導入を検討したいと思います」'
    ],
    useCase: '顧客の積極的な関与や興味の検出'
  },
  {
    id: 'tone_change_negative',
    name: 'トーン急変（ネガへ）',
    description: '会話のトーンが急激にネガティブに変化',
    category: 'critical',
    keywords: ['しかし', 'でも', '問題は', '気になる点', '懸念', '心配', '不安', '難しい', '厳しい'],
    nlpConditions: {
      sentiment: { max: -0.4, required: 'NEGATIVE' },
      magnitude: { min: 1.5 },
      urgency: { indicators: ['問題', '懸念', '心配'], required: 1 }
    },
    riskScore: 90,
    urgencyLevel: 'critical',
    businessImpact: 'high',
    recommendedActions: [
      '即座に状況確認',
      '顧客の懸念点の詳細把握',
      '解決策の即座提案',
      '上長への報告',
      '緊急会議の開催'
    ],
    examples: [
      '「しかし、いくつか気になる点があります」',
      '「問題は、コストが高すぎることです」',
      '「懸念があります」'
    ],
    useCase: '会話のトーンが急激にネガティブに変化'
  },
  {
    id: 'cancellation_termination',
    name: 'キャンセル・取引終了系',
    description: '取引のキャンセルや終了の意向の検出',
    category: 'critical',
    keywords: ['キャンセル', '解約', '終了', 'やめたい', '見送り', '検討し直し', '他社に', '競合', '解約したい'],
    nlpConditions: {
      sentiment: { max: -0.5, required: 'NEGATIVE' },
      magnitude: { min: 1.3 },
      urgency: { indicators: ['キャンセル', '解約', '終了'], required: 1 }
    },
    riskScore: 100,
    urgencyLevel: 'critical',
    businessImpact: 'high',
    recommendedActions: [
      '即座に顧客と直接通話',
      '解約理由の詳細ヒアリング',
      '代替案の提案',
      '上長への緊急報告',
      '顧客維持のための特別提案'
    ],
    examples: [
      '「契約を解約したいと思います」',
      '「キャンセルをお願いします」',
      '「他社に変更したいと思います」'
    ],
    useCase: '取引のキャンセルや終了の意向の検出'
  },
  {
    id: 'upsell_opportunity',
    name: 'アップセルチャンス',
    description: '追加サービスやアップグレードの機会',
    category: 'opportunity',
    keywords: ['追加', 'アップグレード', '拡張', '機能', 'サービス', 'プラン', '上位プラン', 'より良い', '改善'],
    nlpConditions: {
      sentiment: { min: 0.2 },
      magnitude: { min: 0.8 },
      entities: { required: ['追加', 'アップグレード', '拡張'] }
    },
    riskScore: 15,
    urgencyLevel: 'low',
    businessImpact: 'high',
    recommendedActions: [
      '追加サービスの提案',
      'アップグレードプランの紹介',
      'ROIの説明',
      '段階的な導入提案',
      '特別価格の提示'
    ],
    examples: [
      '「追加の機能はありますか」',
      '「アップグレードを検討したい」',
      '「より良いプランはありますか」'
    ],
    useCase: '追加サービスやアップグレードの機会'
  },
  {
    id: 'cold_rejection_polite',
    name: '冷たい拒絶・塩対応',
    description: '顧客からの冷たい拒絶や塩対応の検出',
    category: 'high',
    keywords: ['検討します', '考えます', '連絡します', '後で', '時間がない', '忙しい', '検討中', '保留'],
    nlpConditions: {
      sentiment: { max: 0.1 },
      magnitude: { min: 0.5 },
      urgency: { indicators: ['検討', '考え', '後で'], required: 2 }
    },
    riskScore: 70,
    urgencyLevel: 'medium',
    businessImpact: 'medium',
    recommendedActions: [
      '価値提案の再構築',
      '顧客の課題の深掘り',
      '成功事例の紹介',
      '段階的なアプローチ',
      '定期的なフォローアップ'
    ],
    examples: [
      '「検討させていただきます」',
      '「時間がないので後で」',
      '「考えておきます」'
    ],
    useCase: '顧客からの冷たい拒絶や塩対応の検出'
  },
  {
    id: 'internal_crisis_report',
    name: '社内向け危機通報',
    description: '社内での危機的な状況の通報',
    category: 'critical',
    keywords: ['緊急', '問題', 'トラブル', '障害', 'エラー', 'システムダウン', 'セキュリティ', 'インシデント', '報告'],
    nlpConditions: {
      sentiment: { max: -0.3, required: 'NEGATIVE' },
      magnitude: { min: 1.5 },
      urgency: { indicators: ['緊急', '問題', 'トラブル'], required: 1 }
    },
    riskScore: 95,
    urgencyLevel: 'critical',
    businessImpact: 'high',
    recommendedActions: [
      '即座に技術チームに連絡',
      '状況の詳細把握',
      '影響範囲の確認',
      '顧客への通知準備',
      '上長への緊急報告'
    ],
    examples: [
      '「システムに緊急の問題が発生しています」',
      '「セキュリティインシデントが発生しました」',
      '「重大な障害が発生しています」'
    ],
    useCase: '社内での危機的な状況の通報'
  },
  {
    id: 'unresponded_important_inquiry',
    name: '未返信重要問い合わせ',
    description: '顧客からの重要な問い合わせで未返信のもの',
    category: 'medium',
    keywords: ['問い合わせ', 'お問い合わせ', 'ご質問', '相談', 'お願い', '依頼', '検討', '提案', '見積もり', 'お見積もり', '導入', '導入したい', '興味', '詳しく', '教えて'],
    nlpConditions: {
      sentiment: { min: -0.1, max: 0.5 },
      magnitude: { min: 0.8 },
      urgency: { indicators: ['問い合わせ', '相談', '依頼', '検討'], required: 1 }
    },
    riskScore: 45,
    urgencyLevel: 'medium',
    businessImpact: 'medium',
    recommendedActions: [
      '24時間以内の返信',
      '担当者の明確化',
      '具体的な回答内容の準備',
      'フォローアップのスケジュール',
      '顧客の期待値の確認'
    ],
    examples: [
      '「サービスについて問い合わせがあります」',
      '「導入を検討したいと思います」',
      '「詳しく教えていただけますか」'
    ],
    useCase: '顧客からの重要な問い合わせで未返信のもの'
  },
  {
    id: 'urgent_business_request',
    name: '緊急業務依頼',
    description: '緊急度の高い業務依頼や対応要求',
    category: 'critical',
    keywords: ['至急', '緊急', '早急', 'すぐに', '今すぐ', '急ぎ', '急いで', '優先', '最優先', '重要', '大切', '大事', '対応', '対応して', '処理', '処理して'],
    nlpConditions: {
      sentiment: { min: -0.2, max: 0.3 },
      magnitude: { min: 1.2 },
      urgency: { indicators: ['至急', '緊急', '早急', 'すぐに', '今すぐ'], required: 1 }
    },
    riskScore: 85,
    urgencyLevel: 'critical',
    businessImpact: 'high',
    recommendedActions: [
      '即座に担当者に連絡',
      '1時間以内の対応',
      '優先度の確認',
      '上長への報告',
      '顧客への対応状況連絡'
    ],
    examples: [
      '「至急対応をお願いします」',
      '「緊急の件でご相談があります」',
      '「早急に処理していただけますか」'
    ],
    useCase: '緊急度の高い業務依頼や対応要求'
  }
]

export class PatternMatcherV2 {
  // パターンマッチングの実行
  static matchPatterns(
    subject: string,
    body: string,
    nlpResult: NLPAnalysisResult | null
  ): PatternMatchResult[] {
    const matches: PatternMatchResult[] = []
    const lowerSubject = subject.toLowerCase()
    const lowerBody = body.toLowerCase()
    const combinedText = `${lowerSubject} ${lowerBody}`

    // nlpResultのnullチェック
    if (!nlpResult) {
      console.warn('⚠️ nlpResultがundefinedです。基本的なキーワードマッチングのみ実行します。')
      // 基本的なキーワードマッチングのみ実行
      for (const pattern of DETECTION_PATTERNS) {
        const matchResult = this.evaluatePatternBasic(pattern, combinedText)
        if (matchResult.confidence > 0.3) {
          matches.push(matchResult)
        }
      }
      return matches.sort((a, b) => b.confidence - a.confidence)
    }

    for (const pattern of DETECTION_PATTERNS) {
      const matchResult = this.evaluatePattern(pattern, combinedText, lowerSubject, nlpResult)
      if (matchResult.confidence > 0.3) { // 信頼度30%以上の場合のみ
        matches.push(matchResult)
      }
    }

    // 信頼度順にソート
    return matches.sort((a, b) => b.confidence - a.confidence)
  }

  // 基本的なパターン評価（NLP結果なし）
  private static evaluatePatternBasic(
    pattern: DetectionPattern,
    text: string
  ): PatternMatchResult {
    let confidence = 0
    const matchedConditions: string[] = []

    // キーワードマッチングのみ
    const keywordMatches = pattern.keywords.filter(keyword => 
      text.includes(keyword.toLowerCase())
    )
    if (keywordMatches.length > 0) {
      confidence += Math.min(keywordMatches.length * 0.2, 0.6)
      matchedConditions.push(`キーワード: ${keywordMatches.join(', ')}`)
    }

    // 検知詳細の生成（基本版）
    const detectionDetails = {
      keyword_matches: keywordMatches,
      sentiment_analysis: {
        score: 0,
        magnitude: 0,
        label: 'NEUTRAL'
      },
      urgency_indicators: [],
      confidence_factors: [`キーワード一致: ${keywordMatches.length}個`],
      reasoning: `${pattern.name}として検知されました。キーワード「${keywordMatches.join('、')}」が含まれています。`
    }

    // リスクスコアの上限を100%に制限
    const riskScore = Math.min(100, Math.round(pattern.riskScore * confidence))
    
    return {
      pattern_id: pattern.id,
      pattern_name: pattern.name,
      confidence: Math.min(confidence, 1.0),
      matched_conditions: matchedConditions,
      risk_score: riskScore,
      urgency_level: confidence > 0.6 ? pattern.urgencyLevel : 'low',
      business_impact: confidence > 0.6 ? pattern.businessImpact : 'low',
      recommended_actions: pattern.recommendedActions,
      detection_details: detectionDetails
    }
  }

  // 個別パターンの評価
  private static evaluatePattern(
    pattern: DetectionPattern,
    textLower: string,
    subjectLower: string,
    nlpResult: NLPAnalysisResult
  ): PatternMatchResult {
    let confidence = 0
    const matchedConditions: string[] = []

    // キーワードマッチング（基本スコア 最大0.25）
    const keywordMatches = pattern.keywords.filter(keyword => 
      textLower.includes(keyword.toLowerCase())
    )
    let keywordScore = 0
    if (keywordMatches.length > 0) {
      // キーワード数に応じたスコア（最大0.25）
      keywordScore = Math.min(keywordMatches.length * 0.1, 0.25)
      matchedConditions.push(`キーワード: ${keywordMatches.join(', ')}`)
    }

    // NLP条件の評価（感情・緊急度など）
    const nlpEval = this.evaluateNLPConditions(pattern.nlpConditions, nlpResult, textLower, subjectLower)

    // 信頼度の計算（キーワード + NLP、最大1.0）
    confidence = Math.min(keywordScore + nlpEval.score, 1.0)

    if (nlpEval.matchedConditions.length > 0) {
      matchedConditions.push(...nlpEval.matchedConditions)
    }

    // 二種類以上のシグナル必須（キーワード/感情+強度/緊急度）
    const hasKeyword = keywordMatches.length > 0
    const hasSentimentSignal = Math.abs(nlpResult.sentiment.score) >= 0.15 && nlpResult.sentiment.magnitude >= 0.8
    const urgencyIndicators = pattern.nlpConditions.urgency?.indicators || []
    const urgencyMatches = urgencyIndicators.filter(ind => textLower.includes(ind.toLowerCase()))
    const hasUrgencySignal = urgencyMatches.length > 0
    const signalCount = [hasKeyword, hasSentimentSignal, hasUrgencySignal].filter(Boolean).length
    if (signalCount < 2) {
      confidence = confidence * 0.5
      matchedConditions.push('証拠不足: シグナルが1種類以下')
    }

    // パターン別の必須条件/しきい値
    if (pattern.id === 'unresponded_important_inquiry') {
      if (confidence < 0.45) {
        confidence = 0
      }
    }
    if (pattern.id === 'urgent_business_request') {
      const hasUrgencyInSubject = (pattern.nlpConditions.urgency?.indicators || []).some(ind => subjectLower.includes(ind.toLowerCase()))
      if (!hasUrgencyInSubject && nlpResult.sentiment.magnitude < 1.2) {
        confidence = confidence * 0.7
        matchedConditions.push('条件弱: 件名に緊急語なし かつ 感情強度低')
      }
    }

    // リスクスコアの計算
    let riskScore = this.calculateRiskScore(pattern, confidence, nlpResult)

    // 件名ブースト（緊急語が件名にある場合、最大5%）
    const hasUrgencyInSubject = (pattern.nlpConditions.urgency?.indicators || []).some(ind => subjectLower.includes(ind.toLowerCase()))
    if (hasUrgencyInSubject) {
      riskScore = Math.min(100, Math.round(riskScore * 1.05))
      matchedConditions.push('件名一致ブースト: 緊急語が件名に一致（+5%）')
    }

    // パターン別上限
    if (pattern.id === 'unresponded_important_inquiry') {
      riskScore = Math.min(riskScore, 70)
    } else if (pattern.id === 'follow_up_dissatisfaction') {
      riskScore = Math.min(riskScore, 80)
    } else if (pattern.id === 'complaint_urgent') {
      riskScore = Math.min(riskScore, 95)
    }

    // 緊急度レベルの決定
    const urgencyLevel = this.determineUrgencyLevel(pattern, confidence, nlpResult)
    
    // ビジネスインパクトの評価
    const businessImpact = this.evaluateBusinessImpact(pattern, confidence, nlpResult)

    // 推奨アクションの生成
    const recommendedActions = this.generateRecommendedActions(pattern, urgencyLevel, businessImpact)

    // 検知詳細の生成
    const detectionDetails = this.generateDetectionDetails(pattern, textLower, nlpResult, confidence, matchedConditions)

    return {
      pattern_id: pattern.id,
      pattern_name: pattern.name,
      confidence: Math.min(confidence, 1.0),
      matched_conditions: matchedConditions,
      risk_score: riskScore,
      urgency_level: urgencyLevel,
      business_impact: businessImpact,
      recommended_actions: recommendedActions,
      detection_details: detectionDetails
    }
  }

  // NLP条件の評価（重み: 感情0.35 / 強度0.15 / 緊急0.25）
  private static evaluateNLPConditions(
    conditions: DetectionPattern['nlpConditions'],
    nlpResult: NLPAnalysisResult,
    textLower: string,
    subjectLower: string
  ): { score: number; matchedConditions: string[] } {
    let score = 0
    const matchedConditions: string[] = []

    // 感情分析の評価（最大0.35）
    if (conditions.sentiment) {
      const sentiment = conditions.sentiment
      const currentSentiment = nlpResult.sentiment.score
      const currentLabel = nlpResult.sentiment.label

      if (sentiment.required && currentLabel === sentiment.required) {
        score += 0.35
        matchedConditions.push(`感情: ${currentLabel}`)
      } else if (sentiment.min !== undefined && currentSentiment >= sentiment.min) {
        score += 0.2
        matchedConditions.push(`感情スコア: ${currentSentiment.toFixed(2)}`)
      } else if (sentiment.max !== undefined && currentSentiment <= sentiment.max) {
        score += 0.2
        matchedConditions.push(`感情スコア: ${currentSentiment.toFixed(2)}`)
      }
    }

    // 感情の強度の評価（最大0.15）
    if (conditions.magnitude) {
      const magnitude = conditions.magnitude
      const currentMagnitude = nlpResult.sentiment.magnitude

      if (magnitude.min !== undefined && currentMagnitude >= magnitude.min) {
        score += 0.15
        matchedConditions.push(`感情強度: ${currentMagnitude.toFixed(2)}`)
      } else if (magnitude.max !== undefined && currentMagnitude <= magnitude.max) {
        score += 0.1
        matchedConditions.push(`感情強度: ${currentMagnitude.toFixed(2)}`)
      }
    }

    // 緊急度指標の評価（最大0.25、件名一致は重み2倍だが上限でクランプ）
    if (conditions.urgency) {
      const urgency = conditions.urgency
      const urgencyMatches = urgency.indicators.filter(indicator => 
        textLower.includes(indicator.toLowerCase())
      )
      if (urgencyMatches.length > 0) {
        const baseUrgency = Math.min(urgencyMatches.length * 0.1, 0.25)
        const hasInSubject = urgency.indicators.some(ind => subjectLower.includes(ind.toLowerCase()))
        const urgencyScore = Math.min(baseUrgency * (hasInSubject ? 2 : 1), 0.25)
        score += urgencyScore
        matchedConditions.push(`緊急度指標: ${urgencyMatches.join(', ')}${hasInSubject ? '（件名一致）' : ''}`)
      }
    }

    return { score: Math.min(score, 1.0), matchedConditions }
  }

  // リスクスコアの計算
  private static calculateRiskScore(
    pattern: DetectionPattern,
    confidence: number,
    nlpResult: NLPAnalysisResult
  ): number {
    // 基本スコアを信頼度で調整
    let adjustedScore = pattern.riskScore * confidence
    
    // 感情の強度による微調整（±5%に制限）
    const magnitudeAdjustment = Math.max(-0.05, Math.min(0.05, (nlpResult.sentiment.magnitude - 1.0) * 0.05))
    adjustedScore = adjustedScore * (1 + magnitudeAdjustment)
    
    // ネガティブ感情の場合はリスクを上げる（最大10%）
    if (nlpResult.sentiment.score < -0.3) {
      adjustedScore = adjustedScore * 1.05
    }
    
    // 最終スコアの計算（0-100の範囲で確実に制限）
    const finalScore = Math.max(0, Math.min(100, Math.round(adjustedScore)))
    
    // デバッグログ（100%を超える場合）
    if (finalScore > 100) {
      console.warn(`⚠️ リスクスコアが100%を超えています: ${finalScore}% (パターン: ${pattern.name}, 基本スコア: ${pattern.riskScore}, 信頼度: ${confidence})`)
    }
    
    return finalScore
  }

  // 緊急度レベルの決定
  private static determineUrgencyLevel(
    pattern: DetectionPattern,
    confidence: number,
    nlpResult: NLPAnalysisResult
  ): 'critical' | 'high' | 'medium' | 'low' {
    if (confidence >= 0.8 && nlpResult.sentiment.magnitude >= 1.5) {
      return 'critical'
    } else if (confidence >= 0.6 && nlpResult.sentiment.magnitude >= 1.0) {
      return 'high'
    } else if (confidence >= 0.4 && nlpResult.sentiment.magnitude >= 0.5) {
      return 'medium'
    } else {
      return 'low'
    }
  }

  // ビジネスインパクトの評価
  private static evaluateBusinessImpact(
    pattern: DetectionPattern,
    confidence: number,
    nlpResult: NLPAnalysisResult
  ): 'high' | 'medium' | 'low' {
    if (confidence >= 0.7 && pattern.businessImpact === 'high') {
      return 'high'
    } else if (confidence >= 0.5 && pattern.businessImpact === 'medium') {
      return 'medium'
    } else {
      return 'low'
    }
  }

  // 推奨アクションの生成
  private static generateRecommendedActions(
    pattern: DetectionPattern,
    urgencyLevel: string,
    businessImpact: string
  ): string[] {
    let actions = [...pattern.recommendedActions]
    
    // 緊急度に応じたアクションの追加
    if (urgencyLevel === 'critical') {
      actions.unshift('🚨 緊急対応が必要です')
      actions.push('上長への即座の報告')
    } else if (urgencyLevel === 'high') {
      actions.unshift('⚠️ 優先対応が必要です')
    }
    
    // ビジネスインパクトに応じたアクションの追加
    if (businessImpact === 'high') {
      actions.push('顧客との直接通話')
      actions.push('詳細な影響度調査')
    }
    
    return actions.slice(0, 8) // 最大8件まで
  }

  // パターンの取得
  static getPatternsByCategory(category: string): DetectionPattern[] {
    return DETECTION_PATTERNS.filter(pattern => pattern.category === category)
  }

  static getPatternById(id: string): DetectionPattern | undefined {
    return DETECTION_PATTERNS.find(pattern => pattern.id === id)
  }

  static getAllPatterns(): DetectionPattern[] {
    return [...DETECTION_PATTERNS]
  }

  // 検知詳細の生成
  private static generateDetectionDetails(
    pattern: DetectionPattern,
    text: string,
    nlpResult: NLPAnalysisResult,
    confidence: number,
    matchedConditions: string[]
  ): {
    keyword_matches: string[]
    sentiment_analysis: {
      score: number
      magnitude: number
      label: string
    }
    urgency_indicators: string[]
    confidence_factors: string[]
    reasoning: string
  } {
    // キーワードマッチ
    const keywordMatches = pattern.keywords.filter(keyword => 
      text.toLowerCase().includes(keyword.toLowerCase())
    )

    // 緊急度指標
    const urgencyIndicators = pattern.nlpConditions.urgency?.indicators || []

    // 信頼度要因
    const confidenceFactors = [] as string[]
    confidenceFactors.push(`信頼度: ${(confidence * 100).toFixed(0)}%`)
    if (keywordMatches.length > 0) {
      confidenceFactors.push(`キーワード一致: ${keywordMatches.length}個`)
    }
    if (nlpResult.sentiment.magnitude > 1.0) {
      confidenceFactors.push(`感情強度: 高 (${nlpResult.sentiment.magnitude.toFixed(2)})`)
    }
    if (matchedConditions.length > 0) {
      confidenceFactors.push(`条件一致: ${matchedConditions.length}項目`)
    }

    // 検知理由の説明
    let reasoning = `${pattern.name}として検知されました。`
    if (keywordMatches.length > 0) {
      reasoning += ` キーワードが${keywordMatches.length}個含まれています。`
    }
    const s = nlpResult.sentiment
    if (s.score < -0.3) {
      reasoning += ` ネガティブな感情表現（score: ${s.score.toFixed(2)}）が検出されています。`
    } else if (s.score > 0.3) {
      reasoning += ` ポジティブな感情表現（score: ${s.score.toFixed(2)}）が検出されています。`
    }
    if (s.magnitude > 1.0) {
      reasoning += ` 感情の強度（magnitude: ${s.magnitude.toFixed(2)}）が高いです。`
    }

    return {
      keyword_matches: keywordMatches,
      sentiment_analysis: {
        score: nlpResult.sentiment.score,
        magnitude: nlpResult.sentiment.magnitude,
        label: nlpResult.sentiment.label
      },
      urgency_indicators: urgencyIndicators,
      confidence_factors: confidenceFactors,
      reasoning
    }
  }
} 