"""Measure which foods cooks combine, from the Food.com recipes, offline.

The measure counts how often two foods share a recipe, compares that with
chance, and checks itself on highly rated recipes it never counted. It
predicts what recipe writers put together, which is not proof that a dish
tastes good. It also can't see method, such as yogurt splitting in a hot
tomato braise. Nothing here calls a provider or a database, and the recipe
pipeline doesn't use it.
"""
