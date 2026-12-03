{{- with .Get "file" -}}
{{ printf "\n%s\n" . }}
{{- end -}}
{{- partial "markdown/code-fence.html" (dict "Code" .Inner "Language" (.Get "lang" | default "bash")) -}}
