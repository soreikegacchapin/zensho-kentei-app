-- 全商検定 学習アプリ：ビジネス文書実務検定 速度部門（入力練習）のための追加設定
-- supabase_questions.sql を実行済みのプロジェクトで、SQL Editor に貼り付けて「Run」を1回押してください。
--
-- 問題セットの一覧に「種類」（kind）を加える。
--   choice … 4択問題
--   typing … 速度部門の入力問題（問題の1つ目に "type": "typing" があるもの）

create or replace function public.zensho_list_sets(p_id text, p_pw text)
returns json language plpgsql security definer set search_path = public, extensions as $$
begin
  if not zensho_check_any(p_id, p_pw) then raise exception 'login required'; end if;
  return coalesce((select json_agg(json_build_object(
      'id', id, 'exam_id', exam_id, 'level_name', level_name,
      'question_count', question_count, 'time_limit', time_limit, 'pass_score', pass_score,
      'total', jsonb_array_length(questions), 'updated_at', updated_at,
      'kind', coalesce(questions->0->>'type', 'choice'))
      order by exam_id, created_at)
    from zensho_question_sets), '[]'::json);
end $$;

grant execute on function public.zensho_list_sets(text, text) to anon, authenticated;
