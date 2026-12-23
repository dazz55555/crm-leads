-- Troque pelo e-mail do seu login e rode depois do 001.
-- O resultado precisa dizer 1 linha inserida; 0 significa que o usuário não existe.
insert into public.crm_members (user_id)
select id from auth.users where email = 'SEU_EMAIL_AQUI';
