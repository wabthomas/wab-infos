/** Schéma RH minimal + données pour tester l'aperçu de notification du chat. */
export async function seedChatSchema(db) {
  await db.exec(`CREATE SCHEMA redaction_rh;
    CREATE TABLE redaction_rh.collaborators(id uuid PRIMARY KEY, first_name text, last_name text, archived boolean DEFAULT false);
    CREATE TABLE redaction_rh.employee_profiles(collaborator_id uuid PRIMARY KEY, photo_bytes bytea, photo_mime text);
    CREATE TABLE redaction_rh.chat_rooms(id uuid PRIMARY KEY, kind text, title text, private_key text);`);
  const alice = '00000000-0000-4000-8000-00000000000a';
  const bob = '00000000-0000-4000-8000-00000000000b';
  const group = '10000000-0000-4000-8000-00000000000a';
  const priv = '10000000-0000-4000-8000-00000000000b';
  await db.query(
    `INSERT INTO redaction_rh.collaborators(id,first_name,last_name) VALUES($1,'Alice','Mbala'),($2,'Bob','Kasa')`,
    [alice, bob]
  );
  await db.query(
    `INSERT INTO redaction_rh.employee_profiles(collaborator_id,photo_bytes,photo_mime) VALUES($1,'\\x00','image/jpeg')`,
    [alice]
  );
  await db.query(
    `INSERT INTO redaction_rh.chat_rooms(id,kind,title) VALUES($1,'group','Rédaction Kinshasa'),($2,'private','Discussion privée')`,
    [group, priv]
  );
  // Fil adressé au service RH : l'administration le voit, contrairement à une conversation privée.
  await db.query(
    `INSERT INTO redaction_rh.chat_rooms(id,kind,title,private_key) VALUES($1,'private','Ressources humaines',$2)`,
    ['10000000-0000-4000-8000-00000000000c', `rh:${alice}`]
  );
  return { alice, bob, group, priv, rhThread: '10000000-0000-4000-8000-00000000000c' };
}
