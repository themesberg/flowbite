{{- partial "markdown/code-fence.html" (dict "Code" .Inner "Language" (.Get "lang" | default "html")) -}}
{{- $component := index (split (.Get "agentic" | default "") "/") 0 -}}
{{- $javascript := partial "agentic/javascript.html" (dict "JavaScript" (.Get "javascript" | default "") "Component" $component "Markup" .Inner) -}}
{{- with $javascript -}}
  {{- partial "markdown/code-fence.html" (dict "Code" . "Language" "javascript") -}}
{{- end -}}
{{- with .Get "agentic" -}}
  {{- $source := resources.Get (printf "agentic/%s.html" .) -}}
  {{- if not $source -}}{{- errorf "Missing agentic example: %s" . -}}{{- end -}}
  {{- $code := partial "agentic/code.html" (dict "Component" (index (split . "/") 0) "Markup" $source.Content "Label" ($.Get "agentic_label") "Value" ($.Get "agentic_value")) -}}
  {{- printf "\nUI SDK (agentic code):\n" -}}
  {{- partial "markdown/code-fence.html" (dict "Code" $code "Language" "html") -}}
{{- end -}}
