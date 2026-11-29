# Configuration des accès Campus

`CAMPUS_INITIAL_PASSWORD` est une variable serveur obligatoire pour préparer les accès Campus. En production, la conserver comme variable sensible Vercel, limitée à l’environnement Production. Ne pas la mettre dans les sources, une variable publique ou les exemples de tests. Sans valeur, la préparation renvoie une erreur explicite et aucun nouveau courriel Campus ne peut être construit.

La valeur n’est retournée que par la route authentifiée réservée à la direction, avec `Cache-Control: no-store`. Les gérants et les liens personnels d’accueil ne la reçoivent pas. La direction doit toujours réinitialiser manuellement le compte dans Campus puis confirmer cette opération avant d’envoyer les accès à l’employé.

Les tests utilisent une valeur fictive et un fournisseur de courriel simulé.
