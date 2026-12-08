import { parseMessengerMessage, parseMessengerBatch } from './messengerOrderParser';

describe('messengerOrderParser', () => {
  test('extrait un message Messenger libre (français tunisien)', () => {
    const msg = `Amira Trabelsi
55 44 55 44
Sousse - Akouda
Cité olympique en face pharmacie
2x Robe noire taille M - 65 dt`;

    const parsed = parseMessengerMessage(msg);
    expect(parsed.nom).toBe('Amira Trabelsi');
    expect(parsed.tel).toBe('55445544');
    expect(parsed.gouvernerat).toBe('Sousse');
    expect(parsed.ville).toBe('Akouda');
    expect(parsed.adresse).toContain('Cité olympique');
    expect(parsed.nb_article).toBe('2');
    expect(parsed.prix).toBe('65');
    expect(parsed.designation).toContain('Robe noire');
  });

  test('extrait un message structuré avec étiquettes et 2ème téléphone', () => {
    const msg = `Nom : Mohamed Ben Salah
Tel : +216 22 334 455
Tel 2 : 98765432
Gouvernorat : Le Kef
Ville : Kef Ouest
Adresse : Rue Habib Bourguiba
Produit : Ensemble beige L
Prix : 110 TND
Note : Appeler avant livraison`;

    const parsed = parseMessengerMessage(msg);
    expect(parsed.nom).toBe('Mohamed Ben Salah');
    expect(parsed.tel).toBe('22334455');
    expect(parsed.tel2).toBe('98765432');
    expect(parsed.gouvernerat).toBe('LE Kef');
    expect(parsed.ville).toBe('Kef Ouest');
    expect(parsed.adresse).toBe('Rue Habib Bourguiba');
    expect(parsed.designation).toBe('Ensemble beige L');
    expect(parsed.prix).toBe('110');
    expect(parsed.msg).toBe('Appeler avant livraison');
  });

  test('détecte le gouvernorat à partir de la ville ou en arabe', () => {
    const parsed = parseMessengerMessage(`سلمى المنصوري
29112233
المرسى
حي السعادة
فستان أزرق 79 دينار`);

    expect(parsed.nom).toBe('سلمى المنصوري');
    expect(parsed.tel).toBe('29112233');
    expect(parsed.gouvernerat).toBe('Tunis');
    expect(parsed.ville).toBe('La Marsa');
    expect(parsed.prix).toBe('79');
  });

  test('découpe automatiquement un lot de plusieurs commandes', () => {
    const batch = `Sami Ali
55443322
Sousse, Akouda
Robe 50dt

---

Nour Ben Ali
22113344
Tunis, La Marsa
Chemise 45dt`;

    const list = parseMessengerBatch(batch);
    expect(list).toHaveLength(2);
    expect(list[0].tel).toBe('55443322');
    expect(list[1].tel).toBe('22113344');
    expect(list[1].gouvernerat).toBe('Tunis');
  });
});

