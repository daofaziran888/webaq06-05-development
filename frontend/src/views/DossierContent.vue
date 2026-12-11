<template><div ref="root" /></template>

<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import { reportContent } from '@/dossier/content'
import type { SectionAudience } from '@/dossier/records'

const props = defineProps<{ body: string; audience: SectionAudience }>()
const root = ref<HTMLDivElement>()
watchEffect(() => root.value?.replaceChildren(reportContent(props.body, props.audience)))
</script>
