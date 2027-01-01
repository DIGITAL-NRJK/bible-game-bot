import type { Pool } from "pg";
import { Refus, tirerQuestions, transaction } from "./jeu";

const MAX_EN_ATTENTE = 5;
const DELAI = `interval '3 days'`;

export async function expirerDefis(pool: Pool): Promise<void> {
  await pool.query(`update defis set statut = 'expire' where statut in ('en_attente', 'accepte') and expire_le <= now()`);
}

export async function creerDefi(pool: Pool, moi: string, adversaire: string, theme: string, niveau: number): Promise<string> {
  await expirerDefis(pool);
  // Refuse aussi les thèmes sans question, pour ne pas envoyer un défi injouable.
  await tirerQuestions(pool, theme, niveau, [moi]);
  return transaction(pool, async (db) => {
    // Deux envois simultanés du même joueur passent l'un après l'autre : la limite tient.
    await db.query(`select pg_advisory_xact_lock(hashtext($1))`, [moi]);
    const cible = await db.query(
      `select 1 from "user" u left join preferences p on p.user_id = u.id
       where u.id = $1 and u.id <> $2 and u.role <> 'admin' and not u."enAttente" and coalesce(p.recoit_defis, true)`,
      [adversaire, moi],
    );
    if (!cible.rowCount) throw new Refus("Ce membre ne peut pas être défié.", 404);
    const envoyes = await db.query(`select count(*)::int as n from defis where createur_id = $1 and statut = 'en_attente'`, [moi]);
    if (envoyes.rows[0].n >= MAX_EN_ATTENTE) throw new Refus(`Tu as déjà ${MAX_EN_ATTENTE} défis en attente.`, 409);
    const { rows } = await db.query(
      `insert into defis (createur_id, adversaire_id, theme, niveau, expire_le)
       values ($1, $2, $3, $4, now() + ${DELAI}) on conflict do nothing returning id`,
      [moi, adversaire, theme, niveau],
    );
    if (!rows[0]) throw new Refus("Un défi est déjà en cours entre vous deux.", 409);
    return rows[0].id;
  });
}

/** Seul le joueur défié peut accepter ou refuser. */
export async function repondreDefi(pool: Pool, moi: string, defiId: string, accepte: boolean): Promise<void> {
  await transaction(pool, async (db) => {
    const { rows } = await db.query(
      `select createur_id, theme, niveau from defis
       where id = $1 and adversaire_id = $2 and statut = 'en_attente' and expire_le > now() for update`,
      [defiId, moi],
    );
    const defi = rows[0];
    if (!defi) throw new Refus("Défi introuvable.", 404);
    if (!accepte) {
      await db.query(`update defis set statut = 'refuse' where id = $1`, [defiId]);
      return;
    }
    const questions = await tirerQuestions(db, defi.theme, defi.niveau, [moi, defi.createur_id]);
    await db.query(`update defis set statut = 'accepte', question_ids = $2, expire_le = now() + ${DELAI} where id = $1`, [defiId, questions]);
  });
}

/** Rend la partie du joueur pour ce défi, en la créant la première fois. */
export async function jouerDefi(pool: Pool, moi: string, defiId: string): Promise<string> {
  return transaction(pool, async (db) => {
    const { rows } = await db.query(
      `select question_ids from defis
       where id = $1 and $2 in (createur_id, adversaire_id) and statut = 'accepte' and expire_le > now() for update`,
      [defiId, moi],
    );
    if (!rows[0]) throw new Refus("Défi introuvable.", 404);
    await db.query(`insert into parties (user_id, defi_id, question_ids) values ($1, $2, $3) on conflict (defi_id, user_id) do nothing`, [moi, defiId, rows[0].question_ids]);
    const partie = await db.query(`select id from parties where defi_id = $1 and user_id = $2`, [defiId, moi]);
    return partie.rows[0].id;
  });
}

/** Les défis du joueur. Le score de l'autre n'apparaît qu'une fois que les deux ont joué. */
export async function listerDefis(pool: Pool, moi: string) {
  await expirerDefis(pool);
  const { rows } = await pool.query(
    `select d.id, d.statut, d.theme, d.niveau, d.expire_le, d.createur_id = $1 as envoye, u.name as adversaire,
       coalesce(m.terminee_le is not null, false) as joue,
       case when m.terminee_le is not null then m.points end as mes_points,
       case when d.statut = 'termine' then a.points end as ses_points
     from defis d
     join "user" u on u.id = case when d.createur_id = $1 then d.adversaire_id else d.createur_id end
     left join parties m on m.defi_id = d.id and m.user_id = $1
     left join parties a on a.defi_id = d.id and a.user_id = u.id
     where $1 in (d.createur_id, d.adversaire_id)
     order by d.statut in ('en_attente', 'accepte') desc, d.cree_le desc limit 30`,
    [moi],
  );
  return rows;
}
