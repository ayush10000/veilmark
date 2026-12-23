{{- define "veilmark.sidecar" -}}
- name: veilmark
  image: {{ required "set veilmark.image" .image | quote }}
  securityContext:
    allowPrivilegeEscalation: false
    runAsNonRoot: true
    runAsUser: 1000
    readOnlyRootFilesystem: true
    capabilities:
      drop: ["ALL"]
    seccompProfile:
      type: RuntimeDefault
  envFrom:
    - secretRef:
        name: {{ required "set veilmark.secret" .secret | quote }}
  env:
    - name: PORT
      value: "8787"
    - name: VEILMARK_CONFIG
      value: /etc/veilmark/config.json
  volumeMounts:
    - name: veilmark-config
      mountPath: /etc/veilmark
      readOnly: true
  resources:
    requests:
      cpu: 100m
      memory: 128Mi
    limits:
      cpu: "1"
      memory: 512Mi
  readinessProbe:
    exec:
      command: ["node", "-e", "fetch('http://127.0.0.1:8787/readyz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
    periodSeconds: 10
    timeoutSeconds: 5
  livenessProbe:
    exec:
      command: ["node", "-e", "fetch('http://127.0.0.1:8787/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
    initialDelaySeconds: 20
    periodSeconds: 30
    timeoutSeconds: 5
{{- end }}

{{- define "veilmark.volume" -}}
- name: veilmark-config
  secret:
    secretName: {{ required "set veilmark.configSecret" .configSecret | quote }}
    items:
      - key: config.json
        path: config.json
{{- end }}
