<template>
  <AdminPanel @back-to-game="goGame" />
</template>

<script setup>
import { useRouter } from 'vue-router'
import AdminPanel from '../components/AdminPanel.vue'

const router = useRouter()
const goGame = () => {
  router.push('/game')
}
</script>