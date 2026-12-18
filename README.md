# スグライブ (SuguLive)

ソフトテニス大会向けのライブ速報・スコア管理 Web アプリ。Next.js (App Router) + TypeScript + Tailwind CSS + Supabase。
参加費の徴収・決済機能はありません。

## 第1段階の内容
- 連盟/主催者のアカウント登録・ログイン、ワンクリックのデモログイン(`/admin`)
- 複数大会の管理(作成・複製・アーカイブ/復元・削除)。データはすべて大会ID単位で分離
- 大会ごとの操作画面パスコード(初期値 1234・変更可・解除状態の保持・再ロック)
- ゲストサイト `/live?tournament=ID&venue=ID` と公開スイッチ(非公開中は「大会準備中・公開前」のみ表示)
- 共有URLのコピー、中央ロゴ付きQR(誤り訂正H)、大画面表示・印刷

次の段階: エントリー/対戦表/コート割/スコア入力/受付/スコアシート/審判・スタッフ/進行表(テーブルとRLSは作成済み)。

## セットアップ
1. `npm install`
2. Supabase プロジェクトを作成し、SQL Editor で `supabase/schema.sql` を実行
3. `.env.local` を作成(`.env.example` 参照)
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   NEXT_PUBLIC_SITE_URL=https://your-domain   # 省略可(QRのURLの基準)
   ```
4. `npm run dev`

環境変数が未設定の場合は、ブラウザ内モック(localStorage)で動作します(別端末とは共有されません)。
メール確認が必要な設定の場合、Supabase の Authentication → Providers → Email で「Confirm email」を切ると登録直後にログインできます。

## 構成
- `lib/repository.ts` データ層の入口(Supabase / ブラウザ内モックを自動切替)
- `lib/repo-supabase.ts`, `lib/repo-local.ts` 各実装
- `lib/qr.ts` 依存なしQR生成(L/M/Q/H, v1–40, ロゴ重ね)
- `supabase/schema.sql` テーブル・RLS・関数・Realtime
- `legacy/` 旧 Vite 版(参考。ビルド対象外)

## 第2段階：試合進行・自動スコア計算・公式採点票

- DB: `supabase/schema.sql` の後に `supabase/stage2.sql` を実行（matches 拡張・`match_submissions`・RPC `submit_match_result`）。
- `lib/tennisEngine.ts`: 5/7/9ゲーム、デュース、ファイナルゲーム、サーブ/チェンジサイズ、ポイント履歴・Undo の純粋関数。
- 入力方式: 審判（進行入力）/ 本部（結果入力）/ 選手結果送信（`/report?tournament=ID&match=ID`、管理側で承認）。
- 管理画面タブ: エントリー・対戦表 / 試合・コート / 審判・担当者 / 公開・共有。公式採点票はゲスト側（`/live`）でも閲覧専用で表示。

## 第3段階：進行表・分析・ドロー・OOP・受付・団体戦/リーグ/コンソレ

- DB: `supabase/stage3.sql`（schema → stage2 → stage3 の順）。matches に draw/kind/進出リンク/BYE/団体戦の親子・オーダー、entries に種別、`entry_codes`（受付コード・運営のみ閲覧）、RPC `self_check_in_code`。
- ゲスト（/live）: 下部ナビ（ホーム/進行表/ドロー/試合一覧/お気に入り）、進行表グリッド、試合モーダル、アナリティクス詳細、ドロー（全体/ラウンド・複数枚・拡大・2列）、試合一覧（検索・フィルター・戦績アコーディオン）。お気に入りは端末内保存。
- 運営（/admin）: ドロー（複数枚・リーグ・シード指定・枠入替・BYE/未定・コンソレ）、進行表（OOP・コート数・晴天/雨天パターン）、受付（セルフチェックイン `/checkin`）、団体戦オーダー。

## 運営者管理画面(/operator)

サービス運営者専用の管理画面です(Supabase 接続時のみ)。連盟アカウントとは別の「運営者の合言葉」で入ります。

- 概要(連盟数・大会数・公開中・参加者・試合・進行中)
- 連盟・大会の一覧、停止/再開(停止すると編集不可・ゲスト公開も非表示)、大会名/公開/保管の修正、大会合言葉を 1234 に戻す、試合の結果リセット/削除、大会・連盟の削除
- 全体のお知らせ配信(ゲストサイトのホームと運営画面の上部に表示)
- 操作ログ、運営者の合言葉の変更(10文字以上)

セットアップ: `supabase/stage4_operator.sql` を SQL Editor で実行 → 初期合言葉を作成(ハッシュのみ保存)。
```sql
insert into public.platform_admin(id, pass_hash)
values (1, extensions.crypt('ここに自分の合言葉(10文字以上)', extensions.gen_salt('bf')));
```
合言葉は 5 回連続で間違えると 15 分ロックされます。`/operator` は検索エンジンに載りません。

## ゲストのスコア入力・予選リーグ→決勝・複数日・リーグ編集

- **スコア入力(大会コード)**: 公開中の大会のゲストサイト(ホーム)の「スコア入力(大会コード)」から、大会コード(=運営画面の大会の合言葉。初期値1234)を入力すると、審判・本部入力で結果を入力できます。5回間違えると10分ロック。`supabase/stage5_guest_score.sql` を適用してください。
- **予選リーグ→決勝トーナメント**: ドロータブ「予選リーグ → 決勝トーナメント」で各ブロック上位N組を指定。全リーグが終わると順位に応じて自動で枠が埋まります(同ブロックは1回戦で当たらない配置)。
- **複数日開催**: ドロータブ「開催日(複数日開催)」で開催日数と、ドロー・回戦ごとの開催日(例: 1日目はベスト64まで)を設定。進行表は日ごとのタブ、コート自動割当も日ごとに行います。
- **リーグ組合せの編集**: リーグの参加者をブロック間で入れ替え・移動して対戦表を組み直せます(試合開始前のみ)。
