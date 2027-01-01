import type { Pool } from "pg";
import { filtreTheme, MOIS } from "./jeu";

/** Les 10 premiers et la place du joueur, jamais le bas du tableau. */
export async function classement(pool: Pool, moi: string, periode: "mois" | "tout", theme: string) {
  const { rows } = await pool.query(
    `with totaux as (
       select p.user_id, sum(p.points)::int as points
       from points_classement p left join categories c on c.id = p.categorie_id
       where ($1 = 'tout' or p.mois = ${MOIS}) and ${filtreTheme("$2")}
       group by p.user_id having sum(p.points) > 0
     ), rangs as (
       select t.user_id, t.points, u.name as pseudo, (rank() over (order by t.points desc))::int as rang
       from totaux t join "user" u on u.id = t.user_id left join preferences f on f.user_id = t.user_id
       where u.role <> 'admin' and coalesce(f.dans_classements, true)
     )
     select pseudo, points, rang, user_id = $3 as moi from rangs
     where rang <= 10 or user_id = $3 order by rang, pseudo limit 60`,
    [periode, theme, moi],
  );
  return rows;
}
