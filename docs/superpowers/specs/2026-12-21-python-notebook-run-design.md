# Editar e rodar .py e .ipynb no wmux

## Intenção
Editar e rodar Python e notebooks dentro do wmux, como no VS Code, sem abrir o
Jupyter no browser (o usuário rejeitou essa opção).

## Aprovado (2026-12-21)
- **.py**: a edição troca a `<textarea>` por CodeMirror 6 (cores, números de
  linha, desfazer, busca). Botão **▶ Rodar** abre um terminal dividido abaixo,
  na pasta do arquivo, que roda `python "<arquivo>"`. Clicar de novo reusa esse
  terminal enquanto ele estiver aberto.
- **.ipynb**: abre no CodePane como notebook editável. Células de código usam
  CodeMirror, cada uma com ▶, mais Rodar tudo / Interromper / Reiniciar /
  + Código / + Markdown / Salvar. Saídas abaixo de cada célula: stream, erro,
  `text/html` (em iframe sandbox sem scripts), PNG/JPEG/SVG, texto. O Ctrl+S
  grava o `.ipynb` com as saídas, no formato nbformat 4.
- **Kernel**: um processo `python -u -c <ponte>` por notebook. A ponte usa
  `jupyter_client.KernelManager` e fala JSON por linha via stdin/stdout. O main
  só inicia o kernel para um arquivo que já tem grant (aberto num painel desta
  janela). O kernel morre quando o painel fecha, ao reiniciar e ao sair do app.

## Abordagens consideradas
- Monaco: é o editor do VS Code, mas pesa vários MB. CodeMirror 6 faz o
  necessário com uma fração disso. **Escolhido: CodeMirror.**
- Jupyter Server com a UI no browser do wmux: rejeitado pelo usuário.
- Ponte própria sobre `jupyter_client` (escolhida): zero dependência nova no
  Node, e o protocolo fica com a lib oficial.

## Fora de escopo
IntelliSense/LSP, debugger, escolher venv ou kernel (usa `python` do PATH),
ipywidgets, kernel em painel SSH.

## Limites conhecidos
- Notebook > 2 MB (limite do code-file) não abre.
- Sem `jupyter_client`/`ipykernel`, o notebook mostra o comando `pip install`.
