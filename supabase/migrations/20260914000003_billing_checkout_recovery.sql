-- ============================================================================
-- ExamForge — Phase 31: safe recovery for a checkout that never reached Razorpay
-- ----------------------------------------------------------------------------
-- A provider-plan validation or local plan-write failure used to leave the
-- short-lived CREATING claim in place for 30 minutes. That did not grant Plus,
-- but it made a corrected configuration look like a permanently pending
-- checkout. This owner-only function can remove only a claim for which no
-- provider creation was attempted/recorded. It can never cancel, alter or
-- entitle a subscription.
-- ============================================================================

create function public.billing_abandon_unprepared_checkout(p_checkout_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  delete from public.billing_checkout_sessions
   where id = p_checkout_session_id
     and user_id = v_user_id
     and state = 'CREATING'
     and provider_subscription_id is null;

  return found;
end;
$$;
revoke execute on function public.billing_abandon_unprepared_checkout(uuid) from anon, public;
grant execute on function public.billing_abandon_unprepared_checkout(uuid) to authenticated;
