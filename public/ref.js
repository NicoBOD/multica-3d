// Le numéro d'un ticket, comme Multica le permet : un préfixe d'une à dix lettres ou chiffres (« ABC-123 », « 3D-12 », « A-4 »).
// Un identifiant complet se teste d'abord : il a plus de tirets, les deux ne se confondent pas.
export const REF = /^[A-Z0-9]{1,10}-\d{1,7}$/i;
