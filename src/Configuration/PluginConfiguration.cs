using MediaBrowser.Model.Plugins;

namespace Jellyflix.Planning.Configuration;

/// <summary>
/// Aucune option ici : le planning, sa liste noire et son journal sont gérés depuis la page Planning du site
/// (onglets réservés aux administrateurs) et enregistrés par PlanningController.
/// (Jellyfin a besoin d'une classe de configuration pour initialiser le plugin.)
/// </summary>
public sealed class PluginConfiguration : BasePluginConfiguration
{
}
