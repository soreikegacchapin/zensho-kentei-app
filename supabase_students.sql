-- 全商検定 学習アプリ：学習者のCSV登録と、初回ログイン時のパスワード変更のための追加設定
-- supabase_setup.sql を実行済みのプロジェクトで、SQL Editor に貼り付けて「Run」を1回押してください。
--
-- しくみ：
--   ・管理者画面の「学習者を登録する」で読み込んだ学習者は、仮パスワードで登録され
--     must_change_password が true になる。
--   ・must_change_password が true の学習者は、ログイン直後にパスワード変更画面が表示される。

alter table public.zensho_students
  add column if not exists must_change_password boolean not null default false;

-- 学習者ログイン（パスワード変更が必要かどうかも返すように変更）
create or replace function public.zensho_login(p_id text, p_pw text)
returns json language plpgsql security definer set search_path = public, extensions as $$
begin
  if not zensho_check_student(p_id, p_pw) then return null; end if;
  return (select json_build_object('id', id, 'grade', grade, 'kumi', kumi, 'no', no, 'name', name,
                                   'must_change_password', must_change_password)
          from zensho_students where id = p_id);
end $$;

-- 学習者が自分のパスワードを変更する（今のパスワードの確認が必要）
create or replace function public.zensho_change_password(p_id text, p_pw text, p_new_pw text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
begin
  if not zensho_check_student(p_id, p_pw) then raise exception 'login required'; end if;
  if length(p_new_pw) < 6 then raise exception 'password too short'; end if;
  if p_new_pw = p_pw then raise exception 'password unchanged'; end if;
  update zensho_students
     set password_hash = crypt(p_new_pw, gen_salt('bf')), must_change_password = false
   where id = p_id;
  return true;
end $$;

-- 先生用：学習者をまとめて登録する
--   p_students：[{ "id", "password", "grade", "kumi", "no", "name" }, …]
--   すでに登録されているIDは、学年・組・番号・氏名を更新し、パスワードを仮パスワードに戻す。
--   登録・更新した学習者は、次のログインでパスワードの変更が必要になる。
--   戻り値：{ "inserted": 新しく登録した人数, "updated": 更新した人数 }
create or replace function public.zensho_admin_import_students(p_id text, p_pw text, p_students jsonb)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  s jsonb;
  n_ins int := 0;
  n_upd int := 0;
begin
  if not zensho_check_admin(p_id, p_pw) then raise exception 'login required'; end if;
  for s in select * from jsonb_array_elements(p_students) loop
    if exists (select 1 from zensho_students where id = s->>'id') then
      update zensho_students
         set password_hash = crypt(s->>'password', gen_salt('bf')),
             grade = (s->>'grade')::int, kumi = (s->>'kumi')::int, no = (s->>'no')::int,
             name = s->>'name', must_change_password = true
       where id = s->>'id';
      n_upd := n_upd + 1;
    else
      insert into zensho_students (id, password_hash, grade, kumi, no, name, must_change_password)
      values (s->>'id', crypt(s->>'password', gen_salt('bf')),
              (s->>'grade')::int, (s->>'kumi')::int, (s->>'no')::int, s->>'name', true);
      n_ins := n_ins + 1;
    end if;
  end loop;
  return json_build_object('inserted', n_ins, 'updated', n_upd);
end $$;

grant execute on function public.zensho_login(text, text)                         to anon, authenticated;
grant execute on function public.zensho_change_password(text, text, text)         to anon, authenticated;
grant execute on function public.zensho_admin_import_students(text, text, jsonb)  to anon, authenticated;
