# Catálogo da Georgia

Site: https://brunotravassos08.github.io/georgia-catalogo/
Admin: https://brunotravassos08.github.io/georgia-catalogo/admin/ (ou o link "Admin" no rodapé do site)

## Como funciona

- Os produtos ficam no arquivo `produtos.json` deste repositório.
- As fotos ficam em `img/produtos/`.
- A área de admin altera esses arquivos direto no GitHub. Depois de salvar, o site atualiza em cerca de 1 minuto.
- Os produtos de exemplo (com desenhos em `img/exemplos/`) podem ser editados ou excluídos pelo admin.

## Criar a chave de acesso do admin (feito uma vez pelo Bruno)

1. Abra https://github.com/settings/personal-access-tokens/new
2. **Token name**: `Admin catálogo Georgia`
3. **Expiration**: escolha o prazo mais longo disponível (anote a data para renovar).
4. **Repository access**: *Only select repositories* e marque `georgia-catalogo`.
5. **Permissions > Repository permissions > Contents**: *Read and write*.
6. Clique em **Generate token** e copie a chave (começa com `github_pat_`).
7. No celular da Georgia, abra o admin, cole a chave e deixe marcado "Lembrar neste aparelho".

A chave só consegue mexer neste repositório. Se o celular for perdido ou a chave vazar, apague-a em
https://github.com/settings/personal-access-tokens e crie outra.

## Testar o admin sem publicar

Abra `admin/?demo`. As alterações ficam só no navegador e nada vai para o site.
