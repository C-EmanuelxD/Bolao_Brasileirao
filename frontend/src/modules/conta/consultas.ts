import { useMutation } from '@tanstack/react-query'
import { api } from '../../services/api'

// Ainda não há rota para a pessoa mudar os próprios dados: só o administrador consegue salvar.
export { useMudarParticipante as useSalvarMeusDados } from '../participantes/consultas'

export function useTrocarSenha() {
  return useMutation({
    mutationFn: (senhas: { senha_atual: string; senha_nova: string }) =>
      api.post('/auth/senha', senhas),
    // As senhas não podem ficar guardadas depois que o painel fecha.
    gcTime: 0,
  })
}
