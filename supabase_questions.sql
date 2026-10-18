-- 全商検定 学習アプリ：問題データを Supabase に保存するための追加設定
-- supabase_setup.sql を実行済みのプロジェクトで、SQL Editor に貼り付けて「Run」を1回押してください。
--
-- しくみ：
--   ・管理者画面の「問題を読み込む」で読み込んだ問題を zensho_question_sets に保存する。
--   ・テーブルはアプリから直接は読めない（RLS有効・ポリシーなし）。
--   ・問題はログインした学習者・先生だけが、下の関数経由で取得できる。

create table if not exists public.zensho_question_sets (
  id             bigint generated always as identity primary key,
  exam_id        text not null,
  level_name     text not null,
  question_count int  not null,          -- 1回に出題する問題数
  time_limit     int  not null,          -- 制限時間（分）
  pass_score     int  not null,          -- 合格点
  questions      jsonb not null,         -- 問題の配列
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (exam_id, level_name)
);
alter table public.zensho_question_sets enable row level security;

-- 内部用：学習者または先生のどちらかとしてログインできるか
create or replace function public.zensho_check_any(p_id text, p_pw text)
returns boolean language sql security definer set search_path = public, extensions as $$
  select zensho_check_student(p_id, p_pw) or zensho_check_admin(p_id, p_pw);
$$;

-- 読み込み済みの問題セットの一覧（問題本文は含まない）
create or replace function public.zensho_list_sets(p_id text, p_pw text)
returns json language plpgsql security definer set search_path = public, extensions as $$
begin
  if not zensho_check_any(p_id, p_pw) then raise exception 'login required'; end if;
  return coalesce((select json_agg(json_build_object(
      'id', id, 'exam_id', exam_id, 'level_name', level_name,
      'question_count', question_count, 'time_limit', time_limit, 'pass_score', pass_score,
      'total', jsonb_array_length(questions), 'updated_at', updated_at)
      order by exam_id, created_at)
    from zensho_question_sets), '[]'::json);
end $$;

-- 問題セットの問題本文
create or replace function public.zensho_get_set(p_id text, p_pw text, p_set_id bigint)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not zensho_check_any(p_id, p_pw) then raise exception 'login required'; end if;
  return (select questions from zensho_question_sets where id = p_set_id);
end $$;

-- 先生用：問題セットの保存（同じ検定・同じ級／部門名なら上書き）。保存したセットの番号を返す
create or replace function public.zensho_admin_save_set(
  p_id text, p_pw text, p_exam_id text, p_level_name text,
  p_question_count int, p_time_limit int, p_pass_score int, p_questions jsonb)
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare new_id bigint;
begin
  if not zensho_check_admin(p_id, p_pw) then raise exception 'login required'; end if;
  insert into zensho_question_sets (exam_id, level_name, question_count, time_limit, pass_score, questions)
  values (p_exam_id, p_level_name, p_question_count, p_time_limit, p_pass_score, p_questions)
  on conflict (exam_id, level_name) do update
    set question_count = excluded.question_count, time_limit = excluded.time_limit,
        pass_score = excluded.pass_score, questions = excluded.questions, updated_at = now()
  returning id into new_id;
  return new_id;
end $$;

-- 先生用：問題セットの削除（学習者の成績記録は残る）
create or replace function public.zensho_admin_delete_set(p_id text, p_pw text, p_set_id bigint)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not zensho_check_admin(p_id, p_pw) then raise exception 'login required'; end if;
  delete from zensho_question_sets where id = p_set_id;
end $$;

revoke execute on function public.zensho_check_any(text, text) from public, anon, authenticated;
grant execute on function public.zensho_list_sets(text, text)               to anon, authenticated;
grant execute on function public.zensho_get_set(text, text, bigint)         to anon, authenticated;
grant execute on function public.zensho_admin_save_set(text, text, text, text, int, int, int, jsonb) to anon, authenticated;
grant execute on function public.zensho_admin_delete_set(text, text, bigint) to anon, authenticated;
